#!/usr/bin/env python3
"""
Punjab ITI Student Registration & Classification Portal — Local Server & SQLite API
Zero external dependencies (uses Python standard library: http.server + sqlite3 + json).
"""

import hashlib
import hmac
import json
import mimetypes
import os
import random
import secrets
import sqlite3
import string
from datetime import datetime, timedelta, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "iti_students.db")
PORT = int(os.environ.get("PORT", 8080))
HOST = os.environ.get("HOST", "0.0.0.0" if os.environ.get("PORT") else "127.0.0.1")
ADMIN_TOKENS = set()
IST = timezone(timedelta(hours=5, minutes=30))
BATCH_1_CUTOFF_ISO = "2026-12-12"


def format_ist_date(ts_str=None):
    """Formats an ISO timestamp (or current time) as DD-MM-YYYY in IST."""
    try:
        if ts_str:
            dt = datetime.fromisoformat(str(ts_str).replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(IST).strftime("%d-%m-%Y")
    except Exception:
        pass
    return datetime.now(IST).strftime("%d-%m-%Y")


def parse_ist_iso_date(ts_str=None, sub_date_str=None):
    """Returns YYYY-MM-DD in IST from submissionDate or timestamp."""
    s = str(sub_date_str or "").strip()
    if len(s) == 10 and s[2] == "-" and s[5] == "-":
        return f"{s[6:10]}-{s[3:5]}-{s[0:2]}"
    if len(s) == 10 and s[4] == "-" and s[7] == "-":
        return s
    if ts_str:
        try:
            dt = datetime.fromisoformat(str(ts_str).replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(IST).strftime("%Y-%m-%d")
        except Exception:
            pass
    return ""


def resolve_auto_batch(batch_val, ts_str=None, sub_date_str=None):
    """Auto-assigns Batch 1 to records submitted on or before 12 Dec 2026 when batch is empty."""
    cleaned = str(batch_val or "").strip()
    if cleaned:
        return cleaned
    iso_date = parse_ist_iso_date(ts_str, sub_date_str)
    if iso_date and iso_date <= BATCH_1_CUTOFF_ISO:
        return "Batch 1"
    return ""


def hash_password(password, salt=None):
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100000).hex()
    return f"{salt}${digest}"


def verify_password(password, stored):
    try:
        salt, digest = stored.split("$", 1)
        check = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100000).hex()
        return hmac.compare_digest(check, digest)
    except Exception:
        return False

# Register GeoJSON & SVG MIME types explicitly for Windows
mimetypes.add_type("application/geo+json", ".geojson")
mimetypes.add_type("image/svg+xml", ".svg")


def get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    with get_conn() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS students (
                id TEXT PRIMARY KEY,
                timestamp TEXT NOT NULL,
                state TEXT DEFAULT 'PUNJAB',
                district TEXT NOT NULL,
                itiCode TEXT DEFAULT '',
                itiName TEXT NOT NULL,
                itiType TEXT DEFAULT 'Govt. ITI',
                tradeCode TEXT DEFAULT '',
                tradeName TEXT NOT NULL,
                tradeSector TEXT DEFAULT '',
                session TEXT NOT NULL,
                yearLevel TEXT NOT NULL,
                shift TEXT DEFAULT 'Shift 1',
                rollNo TEXT DEFAULT '',
                name TEXT NOT NULL,
                fatherName TEXT NOT NULL,
                motherName TEXT DEFAULT '',
                dob TEXT NOT NULL,
                gender TEXT NOT NULL,
                category TEXT NOT NULL,
                qualification TEXT NOT NULL,
                marksPct TEXT DEFAULT '',
                areaType TEXT NOT NULL,
                careerGoal TEXT NOT NULL,
                aadhaar TEXT NOT NULL DEFAULT '',
                prnNo TEXT DEFAULT '',
                apaarNo TEXT DEFAULT '',
                mobile TEXT NOT NULL,
                email TEXT DEFAULT '',
                address TEXT NOT NULL,
                pinCode TEXT DEFAULT '',
                photoBase64 TEXT DEFAULT '',
                sigBase64 TEXT DEFAULT '',
                submissionDate TEXT DEFAULT '',
                batch TEXT DEFAULT ''
            )
            """
        )
        # Ensure columns exist on existing DBs
        for col in ("prnNo", "apaarNo", "submissionDate", "batch"):
            try:
                conn.execute(f"ALTER TABLE students ADD COLUMN {col} TEXT DEFAULT ''")
            except sqlite3.OperationalError:
                pass
        # Backfill Batch 1 for existing records submitted on or before 12 Dec 2026
        rows_missing_batch = conn.execute(
            "SELECT id, timestamp, submissionDate FROM students WHERE batch IS NULL OR TRIM(batch) = ''"
        ).fetchall()
        for row in rows_missing_batch:
            auto_b = resolve_auto_batch("", row["timestamp"], row["submissionDate"])
            if auto_b:
                conn.execute("UPDATE students SET batch = ? WHERE id = ?", (auto_b, row["id"]))

        # Admin credentials table
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS admins (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                username TEXT NOT NULL,
                passwordHash TEXT NOT NULL,
                updatedAt TEXT NOT NULL
            )
            """
        )
        admin_row = conn.execute("SELECT username FROM admins WHERE id = 1").fetchone()
        if not admin_row:
            default_user = os.environ.get("ADMIN_USER", "admin")
            default_pass = os.environ.get("ADMIN_PASS", "PunjabITI@2026")
            conn.execute(
                "INSERT INTO admins (id, username, passwordHash, updatedAt) VALUES (1, ?, ?, ?)",
                (default_user, hash_password(default_pass), datetime.now(timezone.utc).isoformat()),
            )
        # ITI Colleges master list table (seeded with the user-provided 8 colleges)
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS iti_colleges (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                district TEXT NOT NULL,
                itiName TEXT NOT NULL,
                itiType TEXT DEFAULT 'Govt. ITI',
                UNIQUE(district, itiName)
            )
            """
        )
        # Ensure all default ITI colleges exist (INSERT OR IGNORE avoids duplicates)
        seed_default_itis(conn)

        # Portal highlights / gallery photos table
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS portal_highlights (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                category TEXT NOT NULL,
                itiName TEXT DEFAULT '',
                district TEXT DEFAULT '',
                caption TEXT DEFAULT '',
                imageBase64 TEXT NOT NULL,
                createdAt TEXT NOT NULL
            )
            """
        )

        conn.commit()
        cur = conn.execute("SELECT COUNT(*) FROM students")
        count = cur.fetchone()[0]
        if count == 0:
            seed_sample_students(conn)


DEFAULT_ITI_COLLEGES = [
    ("RUPNAGAR", "Govt. ITI (W) Morinda", "Govt. ITI (Women)"),
    ("RUPNAGAR", "Govt. ITI Rupnagar", "Govt. ITI"),
    ("RUPNAGAR", "Govt. ITI (W) Rupnagar", "Govt. ITI (Women)"),
    ("RUPNAGAR", "Govt. ITI Anandpur Sahib", "Govt. ITI"),
    ("S.A.S NAGAR", "Govt. ITI (W) Kharar", "Govt. ITI (Women)"),
    ("S.A.S NAGAR", "Govt. ITI (W) S.B.S", "Govt. ITI (Women)"),
    ("S.A.S NAGAR", "Govt. ITI (W) SAS Nagar (Mohali)", "Govt. ITI (Women)"),
    ("SBS NAGAR", "Govt. ITI (W) SBS Nagar", "Govt. ITI (Women)"),
    ("AMRITSAR", "Govt. Art & Craft Teacher Training Institute Amritsar", "Govt. ITI"),
    ("FARIDKOT", "Govt. I.T.I. (W) Jaiton", "Govt. ITI (Women)"),
    ("FARIDKOT", "Govt. I.T.I. (W) Kotakpura", "Govt. ITI (Women)"),
    ("FATEHGARH SAHIB", "Govt. I.T.I. (W) Sirhind at Jalbehra", "Govt. ITI (Women)"),
    ("GURDASPUR", "Govt. I.T.I. (W) Gurdaspur", "Govt. ITI (Women)"),
    ("LUDHIANA", "Govt. I.T.I. (W) Khanna Bullepur", "Govt. ITI (Women)"),
    ("LUDHIANA", "Govt. I.T.I. (W) Samrala", "Govt. ITI (Women)"),
]


def seed_default_itis(conn):
    """Seeds the user-provided ITI college list into SQLite."""
    for dist, name, iti_type in DEFAULT_ITI_COLLEGES:
        conn.execute(
            "INSERT OR IGNORE INTO iti_colleges (district, itiName, itiType) VALUES (?, ?, ?)",
            (dist, name, iti_type),
        )
    conn.commit()


def generate_id(existing_ids=None):
    existing_ids = existing_ids or set()
    while True:
        code = "".join(random.choices(string.digits, k=6))
        sid = f"ITI-PB-{code}"
        if sid not in existing_ids:
            return sid


def seed_sample_students(conn):
    """Seeds the exact 25 student allocation records across Rupnagar, S.A.S Nagar, and SBS Nagar ITIs."""
    user_iti_slots = [
        ("RUPNAGAR", "GR03000172", "Govt. ITI (W) Morinda", "Govt. ITI (Women)", "Female", 4),
        ("RUPNAGAR", "GR03000170", "Govt. ITI Rupnagar", "Govt. ITI", "Male", 3),
        ("S.A.S NAGAR", "GR03000182", "Govt. ITI (W) Kharar", "Govt. ITI (Women)", "Female", 2),
        ("S.A.S NAGAR", "GR03000183", "Govt. ITI (W) S.B.S", "Govt. ITI (Women)", "Female", 1),
        ("SBS NAGAR", "GR03000200", "Govt. ITI (W) SBS Nagar", "Govt. ITI (Women)", "Female", 3),
        ("RUPNAGAR", "GR03000171", "Govt. ITI (W) Rupnagar", "Govt. ITI (Women)", "Female", 5),
        ("S.A.S NAGAR", "GR03000181", "Govt. ITI (W) SAS Nagar (Mohali)", "Govt. ITI (Women)", "Female", 3),
        ("RUPNAGAR", "GR03000173", "Govt. ITI Anandpur Sahib", "Govt. ITI", "Male", 4),
    ]

    now = datetime.now(timezone.utc).isoformat()
    sub_date = format_ist_date(now)
    seed_batch = resolve_auto_batch("", now, sub_date) or "Batch 1"
    used_ids = set()
    seq = 1
    for district, iti_code, iti_name, iti_type, default_gender, count in user_iti_slots:
        for slot_num in range(1, count + 1):
            sid = generate_id(used_ids)
            used_ids.add(sid)
            student_name = f"Student {seq:02d} ({iti_name})"
            conn.execute(
                """
                INSERT INTO students (
                    id, timestamp, state, district, itiCode, itiName, itiType,
                    tradeCode, tradeName, tradeSector, session, yearLevel, shift,
                    rollNo, name, fatherName, motherName, dob, gender, category,
                    qualification, marksPct, areaType, careerGoal, aadhaar, prnNo, apaarNo,
                    mobile, email, address, pinCode, photoBase64, sigBase64, submissionDate, batch
                ) VALUES (?, ?, 'PUNJAB', ?, ?, ?, ?, 'COPA', 'Computer Operator & Programming Assistant (COPA)', 'IT & Computing', '2025-26', '', '', '', ?, 'Pending Father Name', '', '01-01-2005', ?, 'General', '', '', 'Rural', 'Job Placement', ?, '', '', '9000000000', '', ?, '', '', '', ?, ?)
                """,
                (
                    sid, now, district, iti_code, iti_name, iti_type,
                    student_name, default_gender, f"99990000{seq:04d}",
                    f"{iti_name}, Dist. {district.title()}, Punjab", sub_date, seed_batch
                ),
            )
            seq += 1
    conn.commit()


class PortalHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def _send_json(self, data, status=200):
        payload = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Admin-Token")
        self.end_headers()
        self.wfile.write(payload)

    def _is_admin(self):
        token = self.headers.get("X-Admin-Token", "").strip()
        return bool(token and token in ADMIN_TOKENS)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Admin-Token")
        self.end_headers()

    def do_HEAD(self):
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/"):
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
        else:
            super().do_HEAD()

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/health":
            with get_conn() as conn:
                cnt = conn.execute("SELECT COUNT(*) FROM students").fetchone()[0]
            return self._send_json({"status": "ok", "count": cnt})

        if parsed.path == "/api/highlights":
            with get_conn() as conn:
                rows = conn.execute(
                    "SELECT id, title, category, itiName, district, caption, imageBase64, createdAt FROM portal_highlights ORDER BY createdAt DESC, rowid DESC"
                ).fetchall()
            return self._send_json([dict(r) for r in rows])

        if parsed.path == "/api/itis":
            with get_conn() as conn:
                rows = conn.execute(
                    "SELECT id, district, itiName, itiType FROM iti_colleges ORDER BY district ASC, itiName ASC"
                ).fetchall()
            return self._send_json([dict(r) for r in rows])

        if parsed.path == "/api/students":
            is_admin = self._is_admin()
            with get_conn() as conn:
                rows = conn.execute(
                    "SELECT * FROM students ORDER BY timestamp DESC, rowid DESC"
                ).fetchall()
                data = []
                for r in rows:
                    d = dict(r)
                    if not d.get("submissionDate") and d.get("timestamp"):
                        d["submissionDate"] = format_ist_date(d["timestamp"])
                    d["batch"] = resolve_auto_batch(d.get("batch"), d.get("timestamp"), d.get("submissionDate"))
                    if not is_admin:
                        # Mask sensitive identifiers for public visitors
                        aa = str(d.get("aadhaar") or "")
                        d["aadhaar"] = ("XXXX-XXXX-" + aa[-4:]) if len(aa) >= 4 else ""
                        mob = str(d.get("mobile") or "")
                        d["mobile"] = (mob[:2] + "XXXXXX" + mob[-2:]) if len(mob) >= 6 else ""
                        d["email"] = ""
                        d["photoBase64"] = ""
                        d["sigBase64"] = ""
                    data.append(d)
            return self._send_json(data)

        return super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        length = int(self.headers.get("Content-Length", 0))
        raw_body = self.rfile.read(length) if length > 0 else b"{}"
        try:
            body = json.loads(raw_body.decode("utf-8"))
        except json.JSONDecodeError:
            return self._send_json({"status": "error", "message": "Invalid JSON body"}, 400)

        if parsed.path == "/api/admin/login":
            user = str(body.get("username", "")).strip()
            pwd = str(body.get("password", ""))
            with get_conn() as conn:
                row = conn.execute("SELECT username, passwordHash FROM admins WHERE id = 1").fetchone()
            if row and user == row["username"] and verify_password(pwd, row["passwordHash"]):
                token = secrets.token_urlsafe(32)
                ADMIN_TOKENS.add(token)
                return self._send_json({"status": "success", "token": token, "username": row["username"]})
            return self._send_json({"status": "error", "message": "Invalid Admin ID or Password"}, 401)

        if parsed.path == "/api/admin/update":
            if not self._is_admin():
                return self._send_json({"status": "error", "message": "Unauthorized"}, 401)
            new_user = str(body.get("newUsername", "")).strip()
            new_pass = str(body.get("newPassword", "")).strip()
            if len(new_user) < 3 or len(new_pass) < 6:
                return self._send_json({"status": "error", "message": "Username min 3 chars and Password min 6 chars"}, 400)
            with get_conn() as conn:
                conn.execute(
                    "UPDATE admins SET username = ?, passwordHash = ?, updatedAt = ? WHERE id = 1",
                    (new_user, hash_password(new_pass), datetime.now(timezone.utc).isoformat()),
                )
                conn.commit()
            return self._send_json({"status": "success", "username": new_user})

        if parsed.path == "/api/highlights":
            if not self._is_admin():
                return self._send_json({"status": "error", "message": "Admin login required"}, 401)
            items = body.get("items") if isinstance(body, dict) and "items" in body else [body]
            if not isinstance(items, list) or not items:
                return self._send_json({"status": "error", "message": "Provide at least one photo item"}, 400)
            now = datetime.now(timezone.utc).isoformat()
            added = 0
            with get_conn() as conn:
                for it in items:
                    if not isinstance(it, dict):
                        continue
                    img = str(it.get("imageBase64", "")).strip()
                    if not img:
                        continue
                    hid = "HL-" + "".join(random.choices(string.ascii_uppercase + string.digits, k=8))
                    title = str(it.get("title", "")).strip() or "Campus Highlight"
                    category = str(it.get("category", "Group Photo")).strip() or "Group Photo"
                    iti_name = str(it.get("itiName", "")).strip()
                    district = str(it.get("district", "")).strip().upper()
                    caption = str(it.get("caption", "")).strip()
                    conn.execute(
                        "INSERT INTO portal_highlights (id, title, category, itiName, district, caption, imageBase64, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                        (hid, title, category, iti_name, district, caption, img, now),
                    )
                    added += 1
                conn.commit()
                rows = conn.execute(
                    "SELECT id, title, category, itiName, district, caption, imageBase64, createdAt FROM portal_highlights ORDER BY createdAt DESC, rowid DESC"
                ).fetchall()
            return self._send_json({"status": "success", "added": added, "highlights": [dict(r) for r in rows]})

        if parsed.path == "/api/itis":
            if not self._is_admin():
                return self._send_json({"status": "error", "message": "Admin login required"}, 401)
            with get_conn() as conn:
                if body.get("reset"):
                    conn.execute("DELETE FROM iti_colleges")
                    seed_default_itis(conn)
                    rows = conn.execute("SELECT id, district, itiName, itiType FROM iti_colleges ORDER BY district ASC, itiName ASC").fetchall()
                    return self._send_json({"status": "success", "itis": [dict(r) for r in rows]})

                colleges = body.get("colleges", [])
                if not isinstance(colleges, list) or not colleges:
                    return self._send_json({"status": "error", "message": "Provide a non-empty list of colleges"}, 400)
                if body.get("replace"):
                    conn.execute("DELETE FROM iti_colleges")
                added = 0
                for item in colleges:
                    if not isinstance(item, dict):
                        continue
                    dist = str(item.get("district", "")).strip().upper()
                    name = str(item.get("itiName", "")).strip()
                    iti_type = str(item.get("itiType", "Govt. ITI")).strip() or "Govt. ITI"
                    if not dist or not name:
                        continue
                    cur = conn.execute(
                        "INSERT OR IGNORE INTO iti_colleges (district, itiName, itiType) VALUES (?, ?, ?)",
                        (dist, name, iti_type),
                    )
                    if cur.rowcount > 0:
                        added += 1
                conn.commit()
                rows = conn.execute("SELECT id, district, itiName, itiType FROM iti_colleges ORDER BY district ASC, itiName ASC").fetchall()
            return self._send_json({"status": "success", "added": added, "itis": [dict(r) for r in rows]})

        if parsed.path == "/api/students/clear":
            if not self._is_admin():
                return self._send_json({"status": "error", "message": "Unauthorized"}, 401)
            with get_conn() as conn:
                conn.execute("DELETE FROM students")
                conn.commit()
            return self._send_json({"status": "success"})

        if parsed.path == "/api/students":
            required = ["district", "itiName", "tradeName", "session", "name", "fatherName", "dob", "gender", "category", "aadhaar", "areaType", "careerGoal", "mobile", "address"]
            missing = [f for f in required if not str(body.get(f, "")).strip()]
            if missing:
                return self._send_json({"status": "error", "message": f"Missing required fields: {', '.join(missing)}"}, 400)
            aadhaar_val = str(body.get("aadhaar", "")).strip()
            if not aadhaar_val.isdigit() or len(aadhaar_val) != 12:
                return self._send_json({"status": "error", "message": "Aadhaar must be exactly 12 digits"}, 400)

            with get_conn() as conn:
                existing = {r[0] for r in conn.execute("SELECT id FROM students").fetchall()}
                sid = generate_id(existing)
                ts = datetime.now(timezone.utc).isoformat()
                sub_date = str(body.get("submissionDate", "")).strip() or format_ist_date(ts)
                batch_val = resolve_auto_batch(body.get("batch", ""), ts, sub_date)
                conn.execute(
                    """
                    INSERT INTO students (
                        id, timestamp, state, district, itiCode, itiName, itiType,
                        tradeCode, tradeName, tradeSector, session, yearLevel, shift,
                        rollNo, name, fatherName, motherName, dob, gender, category,
                        qualification, marksPct, areaType, careerGoal, aadhaar, prnNo, apaarNo,
                        mobile, email, address, pinCode, photoBase64, sigBase64, submissionDate, batch
                    ) VALUES (?, ?, 'PUNJAB', ?, ?, ?, ?, ?, ?, ?, ?, '', '', '', ?, ?, ?, ?, ?, ?, '', '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        sid, ts,
                        str(body.get("district", "")).strip().upper(),
                        str(body.get("itiCode", "")).strip(),
                        str(body.get("itiName", "")).strip(),
                        str(body.get("itiType", "Govt. ITI")).strip(),
                        str(body.get("tradeCode", "")).strip(),
                        str(body.get("tradeName", "")).strip(),
                        str(body.get("tradeSector", "")).strip(),
                        str(body.get("session", "")).strip(),
                        str(body.get("name", "")).strip(),
                        str(body.get("fatherName", "")).strip(),
                        str(body.get("motherName", "")).strip(),
                        str(body.get("dob", "")).strip(),
                        str(body.get("gender", "")).strip(),
                        str(body.get("category", "")).strip(),
                        str(body.get("areaType", "")).strip(),
                        str(body.get("careerGoal", "")).strip(),
                        aadhaar_val,
                        str(body.get("prnNo", "")).strip(),
                        str(body.get("apaarNo", "")).strip(),
                        str(body.get("mobile", "")).strip(),
                        str(body.get("email", "")).strip(),
                        str(body.get("address", "")).strip(),
                        str(body.get("pinCode", "")).strip(),
                        str(body.get("photoBase64", "")),
                        str(body.get("sigBase64", "")),
                        sub_date,
                        batch_val,
                    ),
                )
                conn.commit()
                created = dict(conn.execute("SELECT * FROM students WHERE id = ?", (sid,)).fetchone())
            return self._send_json({"status": "success", "id": sid, "student": created}, 201)

        if parsed.path == "/api/students/import":
            if not self._is_admin():
                return self._send_json({"status": "error", "message": "Admin login required for bulk import"}, 401)
            records = body.get("records", []) if isinstance(body, dict) else body
            if not isinstance(records, list) or not records:
                return self._send_json({"status": "error", "message": "Provide a non-empty list of records"}, 400)
            inserted = 0
            with get_conn() as conn:
                existing = {r[0] for r in conn.execute("SELECT id FROM students").fetchall()}
                ts = datetime.now(timezone.utc).isoformat()
                for rec in records:
                    if not isinstance(rec, dict) or not rec.get("name") or not rec.get("district"):
                        continue
                    sid = str(rec.get("id") or "").strip() or generate_id(existing)
                    if sid in existing:
                        sid = generate_id(existing)
                    existing.add(sid)
                    rec_ts = rec.get("timestamp", ts)
                    rec_sub_date = str(rec.get("submissionDate") or "").strip() or format_ist_date(rec_ts)
                    rec_batch = resolve_auto_batch(rec.get("batch", ""), rec_ts, rec_sub_date)
                    conn.execute(
                        """
                        INSERT INTO students (
                            id, timestamp, state, district, itiCode, itiName, itiType,
                            tradeCode, tradeName, tradeSector, session, yearLevel, shift,
                            rollNo, name, fatherName, motherName, dob, gender, category,
                            qualification, marksPct, areaType, careerGoal, aadhaar, prnNo, apaarNo,
                            mobile, email, address, pinCode, photoBase64, sigBase64, submissionDate, batch
                        ) VALUES (?, ?, 'PUNJAB', ?, ?, ?, ?, ?, ?, ?, ?, '', '', '', ?, ?, ?, ?, ?, ?, '', '', ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?, ?)
                        """,
                        (
                            sid, rec_ts,
                            str(rec.get("district", "")).strip().upper(),
                            str(rec.get("itiCode", "")).strip(),
                            str(rec.get("itiName", "Govt. ITI")).strip(),
                            str(rec.get("itiType", "Govt. ITI")).strip(),
                            str(rec.get("tradeCode", "")).strip(),
                            str(rec.get("tradeName", "COPA")).strip(),
                            str(rec.get("tradeSector", "")).strip(),
                            str(rec.get("session", "2025-26")).strip(),
                            str(rec.get("name", "")).strip(),
                            str(rec.get("fatherName", "")).strip(),
                            str(rec.get("motherName", "")).strip(),
                            str(rec.get("dob", "01-01-2005")).strip(),
                            str(rec.get("gender", "Male")).strip(),
                            str(rec.get("category", "General")).strip(),
                            str(rec.get("areaType", "Rural")).strip(),
                            str(rec.get("careerGoal", "Job Placement")).strip(),
                            str(rec.get("aadhaar", "")).strip(),
                            str(rec.get("prnNo", "")).strip(),
                            str(rec.get("apaarNo", "")).strip(),
                            str(rec.get("mobile", "")).strip(),
                            str(rec.get("email", "")).strip(),
                            str(rec.get("address", "")).strip(),
                            str(rec.get("pinCode", "")).strip(),
                            rec_sub_date,
                            rec_batch,
                        ),
                    )
                    inserted += 1
                conn.commit()
            return self._send_json({"status": "success", "inserted": inserted})

        return self._send_json({"status": "error", "message": "Endpoint not found"}, 404)

    def do_PUT(self):
        if not self._is_admin():
            return self._send_json({"status": "error", "message": "Admin login required"}, 401)
        parsed = urlparse(self.path)
        length = int(self.headers.get("Content-Length", 0))
        raw_body = self.rfile.read(length) if length > 0 else b"{}"
        try:
            body = json.loads(raw_body.decode("utf-8"))
        except json.JSONDecodeError:
            return self._send_json({"status": "error", "message": "Invalid JSON body"}, 400)

        if parsed.path.startswith("/api/highlights/"):
            hid = parsed.path.split("/api/highlights/", 1)[1].strip("/")
            hl_fields = ["title", "category", "itiName", "district", "caption", "imageBase64"]
            updates = []
            params = []
            for field in hl_fields:
                if field in body:
                    val = str(body[field]).strip()
                    if field == "district":
                        val = val.upper()
                    updates.append(f"{field} = ?")
                    params.append(val)
            if not updates:
                return self._send_json({"status": "error", "message": "No fields to update"}, 400)
            params.append(hid)
            with get_conn() as conn:
                cur = conn.execute(f"UPDATE portal_highlights SET {', '.join(updates)} WHERE id = ?", params)
                conn.commit()
                if cur.rowcount == 0:
                    return self._send_json({"status": "error", "message": "Highlight not found"}, 404)
                updated = dict(conn.execute(
                    "SELECT id, title, category, itiName, district, caption, imageBase64, createdAt FROM portal_highlights WHERE id = ?",
                    (hid,),
                ).fetchone())
            return self._send_json({"status": "success", "highlight": updated})

        if not parsed.path.startswith("/api/students/"):
            return self._send_json({"status": "error", "message": "Endpoint not found"}, 404)
        sid = parsed.path.split("/api/students/", 1)[1].strip("/")

        editable_fields = [
            "district", "itiCode", "itiName", "itiType", "tradeCode", "tradeName",
            "tradeSector", "session", "batch", "name", "fatherName", "motherName", "dob",
            "gender", "category", "areaType", "careerGoal", "aadhaar", "prnNo",
            "apaarNo", "mobile", "email", "address", "pinCode", "photoBase64"
        ]
        updates = []
        params = []
        for field in editable_fields:
            if field in body:
                val = str(body[field]).strip()
                if field == "district":
                    val = val.upper()
                updates.append(f"{field} = ?")
                params.append(val)

        if not updates:
            return self._send_json({"status": "error", "message": "No fields to update"}, 400)

        params.append(sid)
        with get_conn() as conn:
            cur = conn.execute(f"UPDATE students SET {', '.join(updates)} WHERE id = ?", params)
            conn.commit()
            if cur.rowcount == 0:
                return self._send_json({"status": "error", "message": "Record not found"}, 404)
            updated = dict(conn.execute("SELECT * FROM students WHERE id = ?", (sid,)).fetchone())
        return self._send_json({"status": "success", "student": updated})

    def do_DELETE(self):
        if not self._is_admin():
            return self._send_json({"status": "error", "message": "Admin login required"}, 401)
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/highlights/"):
            hid = parsed.path.split("/api/highlights/", 1)[1].strip("/")
            with get_conn() as conn:
                cur = conn.execute("DELETE FROM portal_highlights WHERE id = ?", (hid,))
                conn.commit()
                if cur.rowcount == 0:
                    return self._send_json({"status": "error", "message": "Highlight not found"}, 404)
            return self._send_json({"status": "success", "deleted": hid})
        if parsed.path.startswith("/api/itis/"):
            cid = parsed.path.split("/api/itis/", 1)[1].strip("/")
            with get_conn() as conn:
                cur = conn.execute("DELETE FROM iti_colleges WHERE id = ?", (cid,))
                conn.commit()
                if cur.rowcount == 0:
                    return self._send_json({"status": "error", "message": "College not found"}, 404)
            return self._send_json({"status": "success", "deleted": cid})
        if parsed.path.startswith("/api/students/"):
            sid = parsed.path.split("/api/students/", 1)[1].strip("/")
            with get_conn() as conn:
                cur = conn.execute("DELETE FROM students WHERE id = ?", (sid,))
                conn.commit()
                if cur.rowcount == 0:
                    return self._send_json({"status": "error", "message": "Record not found"}, 404)
            return self._send_json({"status": "success", "deleted": sid})
        return self._send_json({"status": "error", "message": "Endpoint not found"}, 404)


if __name__ == "__main__":
    init_db()
    server = ThreadingHTTPServer((HOST, PORT), PortalHandler)
    print(f"Punjab ITI Student Portal running at http://{HOST}:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server.")
        server.server_close()
