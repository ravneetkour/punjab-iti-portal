/**
 * Punjab ITI Student Information & Classification Portal
 * Handles Registration, Live Analytics, 23-District Map,
 * Multi-Dimensional Classification Explorer, Admin Panel & PDF/Excel Exports.
 */

const LOCAL_STORAGE_KEY = 'punjab_iti_students_v1';
const ITI_COLLEGES_STORAGE_KEY = 'punjab_iti_custom_colleges_v1';
const REMOVED_DEFAULT_ITIS_KEY = 'punjab_iti_removed_defaults_v1';
const HIGHLIGHTS_STORAGE_KEY = 'punjab_iti_highlights_v1';
const CLOUD_API_STORAGE_KEY = 'punjab_iti_cloud_url';
const STATIC_ADMIN_KEY = 'punjab_iti_admin_creds';
const DEFAULT_CLOUD_API_URL = 'https://script.google.com/macros/s/AKfycbwXDfLEeaUXYZ8wHVhmCNE6aMfjTK8_SKVCNHV5EdVT8JyP9eCAZ74fyclChBFL4cLA/exec';
const DEFAULT_ADMIN_USER = 'admin';
const DEFAULT_ADMIN_SHA256 = '6e8f6e82ffed0505a478332af46a4def51713c2f4b0699fb0d534d79bc8bcdaf';

let allStudents = [];
let filteredStudents = [];
let allHighlights = [];
let currentHighlightFilter = 'ALL';
let currentGroupDim = 'district';
let currentClassifyMode = 'group';
let lastCreatedStudent = null;
let _dashCharts = {};
let _classifyChart = null;
let _usingLocalFallback = false;
let adminToken = sessionStorage.getItem('punjab_iti_admin_token') || '';
let currentAdminUser = sessionStorage.getItem('punjab_iti_admin_user') || '';

function isLocalServer() {
  return location.hostname === '127.0.0.1' || location.hostname === 'localhost';
}

function getApiBase() {
  const override = (localStorage.getItem(CLOUD_API_STORAGE_KEY) || '').trim();
  if (override) return override.replace(/\/+$/, '');
  if (isLocalServer()) return '';
  return (DEFAULT_CLOUD_API_URL || '').trim().replace(/\/+$/, '');
}

function isCloudGas(base = getApiBase()) {
  return Boolean(base && base.includes('script.google.com'));
}

function fitDataUrlUnderLimit(dataUrl, maxChars = 1400000) {
  if (!dataUrl || dataUrl.length <= maxChars) return Promise.resolve(dataUrl || '');
  return new Promise(resolve => {
    const img = new Image();
    img.onerror = () => resolve(dataUrl.slice(0, maxChars));
    img.onload = () => {
      const steps = [
        [1280, 0.84], [960, 0.78], [720, 0.72], [580, 0.65]
      ];
      let out = dataUrl;
      const c = document.createElement('canvas');
      for (const [maxDim, q] of steps) {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        const scale = Math.min(1, maxDim / Math.max(1, w, h));
        c.width = Math.max(1, Math.round(w * scale));
        c.height = Math.max(1, Math.round(h * scale));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        out = c.toDataURL('image/jpeg', q);
        if (out.length <= maxChars) break;
      }
      resolve(out);
    };
    img.src = dataUrl;
  });
}

async function resolveEditableDataUrl(src) {
  const val = String(src || '').trim();
  if (!val || val.startsWith('data:')) return val;
  const base = getApiBase();
  if (/^https?:\/\//i.test(val) && isCloudGas(base)) {
    try {
      const res = await fetch(`${base}?action=getFileData&url=${encodeURIComponent(val)}`, { cache: 'no-store' });
      const json = await res.json();
      if (json && json.status === 'success' && json.dataUrl) return json.dataUrl;
    } catch (e) { /* fall back to original URL */ }
  }
  return val;
}

function maskAadhaar(val) {
  const s = String(val || '').trim();
  return s.length >= 4 ? `XXXX-XXXX-${s.slice(-4)}` : '—';
}

function maskMobile(val) {
  const s = String(val || '').trim();
  return s.length >= 6 ? `${s.slice(0, 2)}XXXXXX${s.slice(-2)}` : '—';
}

function authHeaders(extra = {}) {
  const h = { ...extra };
  if (adminToken) h['X-Admin-Token'] = adminToken;
  return h;
}

async function sha256Hex(str) {
  const data = new TextEncoder().encode(str);
  const hashBuf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

// ── UTILITY HELPERS ─────────────────────────────────────────────
function switchTab(tabId) {
  const el = document.getElementById(tabId);
  if (el && window.bootstrap) {
    new bootstrap.Tab(el).show();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function countBy(arr, key) {
  return arr.reduce((acc, item) => {
    const val = (item[key] && String(item[key]).trim()) ? String(item[key]).trim() : 'Not Specified';
    acc[val] = (acc[val] || 0) + 1;
    return acc;
  }, {});
}

// ── DATA LAYER (Python SQLite API with localStorage fallback) ───
function formatDobDisplay(dob) {
  if (!dob) return '—';
  const str = String(dob).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split('-');
    return `${d}-${m}-${y}`;
  }
  return str;
}

function parseSubmissionDateObj(val) {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  const str = String(val).trim();
  if (!str) return null;
  const dmy = str.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (dmy) {
    const dt = new Date(`${dmy[3]}-${dmy[2]}-${dmy[1]}T00:00:00+05:30`);
    return isNaN(dt.getTime()) ? null : dt;
  }
  const ymd = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymd) {
    const dt = new Date(`${ymd[1]}-${ymd[2]}-${ymd[3]}T00:00:00+05:30`);
    return isNaN(dt.getTime()) ? null : dt;
  }
  const dt = new Date(str);
  return isNaN(dt.getTime()) ? null : dt;
}

function formatSubmissionDate(val, withTime = false) {
  const dt = parseSubmissionDateObj(val);
  if (!dt) return '—';
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).formatToParts(dt);
    const map = {};
    parts.forEach(p => { map[p.type] = p.value; });
    const dateStr = `${map.day}-${map.month}-${map.year}`;
    if (!withTime || /^\d{2}-\d{2}-\d{4}$/.test(String(val).trim())) return dateStr;
    const timeStr = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    }).format(dt);
    return `${dateStr}, ${timeStr}`;
  } catch {
    return String(val);
  }
}

function getStudentSubmissionDate(s) {
  if (!s) return '—';
  return formatSubmissionDate(s.submissionDate || s.timestamp || '');
}

function getStudentSubmissionDateTime(s) {
  if (!s) return '—';
  const tsVal = s.timestamp || s.submissionDate || '';
  const formatted = formatSubmissionDate(tsVal, true);
  return formatted !== '—' ? formatted : getStudentSubmissionDate(s);
}

function getSubmissionIsoDateKey(s) {
  const dt = parseSubmissionDateObj(s?.timestamp || s?.submissionDate || '');
  if (!dt) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(dt);
    const map = {};
    parts.forEach(p => { map[p.type] = p.value; });
    return `${map.year}-${map.month}-${map.day}`;
  } catch {
    return '';
  }
}

const BATCH_1_CUTOFF_ISO = '2026-12-12';

function resolveStudentBatch(s) {
  const existing = String(s?.batch || '').trim();
  if (existing) return existing;
  const isoKey = getSubmissionIsoDateKey(s);
  if (isoKey && isoKey <= BATCH_1_CUTOFF_ISO) return 'Batch 1';
  return '';
}

function normalizeStudentRecord(s) {
  if (!s || typeof s !== 'object') return s;
  const subDate = getStudentSubmissionDate(s);
  const normalized = {
    ...s,
    submissionDate: subDate === '—' ? '' : subDate
  };
  normalized.batch = resolveStudentBatch(normalized);
  return normalized;
}

function updateFormSubmissionDateBadge() {
  const el = document.getElementById('formSubmissionDate');
  if (el) el.textContent = formatSubmissionDate(new Date());
}

function populateDobDropdowns(dayId, monthId, yearId) {
  const dSel = document.getElementById(dayId);
  const mSel = document.getElementById(monthId);
  const ySel = document.getElementById(yearId);
  if (dSel && dSel.options.length <= 1) {
    for (let d = 1; d <= 31; d++) {
      const val = String(d).padStart(2, '0');
      dSel.insertAdjacentHTML('beforeend', `<option value="${val}">${val}</option>`);
    }
  }
  const months = ['01 - Jan', '02 - Feb', '03 - Mar', '04 - Apr', '05 - May', '06 - Jun', '07 - Jul', '08 - Aug', '09 - Sep', '10 - Oct', '11 - Nov', '12 - Dec'];
  if (mSel && mSel.options.length <= 1) {
    months.forEach((label, idx) => {
      const val = String(idx + 1).padStart(2, '0');
      mSel.insertAdjacentHTML('beforeend', `<option value="${val}">${label}</option>`);
    });
  }
  if (ySel && ySel.options.length <= 1) {
    for (let y = 2012; y >= 1980; y--) {
      ySel.insertAdjacentHTML('beforeend', `<option value="${y}">${y}</option>`);
    }
  }
}

function getDobFromDropdowns(dayId, monthId, yearId) {
  const d = document.getElementById(dayId)?.value;
  const m = document.getElementById(monthId)?.value;
  const y = document.getElementById(yearId)?.value;
  if (!d || !m || !y) return '';
  const dt = new Date(Number(y), Number(m) - 1, Number(d));
  if (dt.getFullYear() !== Number(y) || dt.getMonth() !== Number(m) - 1 || dt.getDate() !== Number(d)) {
    return '';
  }
  return `${d}-${m}-${y}`;
}

function setDobDropdowns(dayId, monthId, yearId, dobStr) {
  const disp = formatDobDisplay(dobStr);
  const parts = disp.split('-');
  if (parts.length === 3) {
    if (document.getElementById(dayId)) document.getElementById(dayId).value = parts[0];
    if (document.getElementById(monthId)) document.getElementById(monthId).value = parts[1];
    if (document.getElementById(yearId)) document.getElementById(yearId).value = parts[2];
  }
}

function getDefaultSeedStudents() {
  const slots = [
    ['RUPNAGAR', 'GR03000172', 'Govt. ITI (W) Morinda', 'Govt. ITI (Women)', 'Female', 4],
    ['RUPNAGAR', 'GR03000170', 'Govt. ITI Rupnagar', 'Govt. ITI', 'Male', 3],
    ['S.A.S NAGAR', 'GR03000182', 'Govt. ITI (W) Kharar', 'Govt. ITI (Women)', 'Female', 2],
    ['S.A.S NAGAR', 'GR03000183', 'Govt. ITI (W) S.B.S', 'Govt. ITI (Women)', 'Female', 1],
    ['SBS NAGAR', 'GR03000200', 'Govt. ITI (W) SBS Nagar', 'Govt. ITI (Women)', 'Female', 3],
    ['RUPNAGAR', 'GR03000171', 'Govt. ITI (W) Rupnagar', 'Govt. ITI (Women)', 'Female', 5],
    ['S.A.S NAGAR', 'GR03000181', 'Govt. ITI (W) SAS Nagar (Mohali)', 'Govt. ITI (Women)', 'Female', 3],
    ['RUPNAGAR', 'GR03000173', 'Govt. ITI Anandpur Sahib', 'Govt. ITI', 'Male', 4]
  ];
  const out = [];
  let seq = 1;
  slots.forEach(([dist, itiCode, itiName, itiType, gender, count]) => {
    for (let i = 0; i < count; i++) {
      out.push(normalizeStudentRecord({
        id: `ITI-PB-${100100 + seq}`,
        timestamp: new Date().toISOString(),
        state: 'PUNJAB',
        district: dist,
        itiCode,
        itiName,
        itiType,
        tradeCode: 'COPA',
        tradeName: 'Computer Operator & Programming Assistant (COPA)',
        tradeSector: 'IT & Computing',
        session: '2025-26',
        name: `Student ${String(seq).padStart(2, '0')} (${itiName})`,
        fatherName: 'Pending Father Name',
        motherName: '',
        dob: '01-01-2005',
        gender,
        category: 'General',
        areaType: 'Rural',
        careerGoal: 'Job Placement',
        aadhaar: `99990000${String(seq).padStart(4, '0')}`,
        prnNo: '',
        apaarNo: '',
        mobile: '9000000000',
        email: '',
        address: `${itiName}, Dist. ${dist}, Punjab`,
        pinCode: '',
        photoBase64: '',
        sigBase64: ''
      }));
      seq++;
    }
  });
  return out;
}

async function fetchStudents(forceRefresh = false) {
  if (!forceRefresh && allStudents.length > 0 && !_usingLocalFallback) {
    return allStudents;
  }
  const base = getApiBase();
  const url = base && base.includes('script.google.com') ? `${base}?action=list` : `${base}/api/students`;
  try {
    const res = await fetch(url, { cache: 'no-store', headers: base ? {} : authHeaders() });
    if (!res.ok) throw new Error('API error');
    const data = await res.json();
    _usingLocalFallback = false;
    const rawList = Array.isArray(data) ? data : (Array.isArray(data.data) ? data.data : []);
    allStudents = rawList.map(normalizeStudentRecord);
    return allStudents;
  } catch (err) {
    _usingLocalFallback = true;
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (raw) {
        allStudents = JSON.parse(raw).map(normalizeStudentRecord);
      } else {
        allStudents = getDefaultSeedStudents();
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(allStudents));
      }
    } catch {
      allStudents = getDefaultSeedStudents();
    }
    return allStudents;
  }
}

async function gasPostJson(base, body) {
  const res = await fetch(base, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body)
  });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch (e) {
    const clean = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const needsDrive = /DriveApp|permission|Authorization/i.test(clean);
    return {
      status: 'error',
      driveAuthRequired: needsDrive,
      message: needsDrive
        ? 'Google Drive access is not authorized yet in Apps Script (run authorizeDrive once).'
        : 'Cloud Apps Script returned a non-JSON response.'
    };
  }
}

async function createStudentRecord(payload) {
  const base = getApiBase();
  const nowIso = new Date().toISOString();
  const submissionDate = payload.submissionDate || formatSubmissionDate(nowIso);
  if (!_usingLocalFallback || base) {
    try {
      const isGas = isCloudGas(base);
      const sendPayload = { submissionDate, ...payload };
      if (isGas) {
        if (sendPayload.photoBase64) {
          sendPayload.photoBase64 = await fitDataUrlUnderLimit(sendPayload.photoBase64, 450000);
        }
        let json;
        try {
          json = await gasPostJson(base, { action: 'create', ...sendPayload });
        } catch (netErr) {
          json = { status: 'error', driveAuthRequired: true, message: netErr.message };
        }
        if (json.status !== 'success' && sendPayload.photoBase64) {
          // Fallback cleanly to compact cell-sized photo or text-only so student registration is never lost
          const compactPayload = { ...sendPayload, photoBase64: await fitDataUrlUnderLimit(sendPayload.photoBase64, 38000) };
          try { json = await gasPostJson(base, { action: 'create', ...compactPayload }); } catch (e2) {}
          if (!json || json.status !== 'success') {
            json = await gasPostJson(base, { action: 'create', ...sendPayload, photoBase64: '' });
          } else {
            Object.assign(sendPayload, compactPayload);
          }
        }
        if (json && json.status === 'success') {
          const student = normalizeStudentRecord(
            json.student || { id: json.id, timestamp: nowIso, submissionDate, state: 'PUNJAB', ...sendPayload }
          );
          allStudents.unshift(student);
          return student;
        }
        throw new Error((json && json.message) || 'Failed to save student');
      }

      const res = await fetch(`${base}/api/students`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sendPayload)
      });
      const json = await res.json();
      if (res.ok && json.status === 'success') {
        const student = normalizeStudentRecord(
          json.student || { id: json.id, timestamp: nowIso, submissionDate, state: 'PUNJAB', ...sendPayload }
        );
        allStudents.unshift(student);
        return student;
      }
      throw new Error(json.message || 'Failed to save student');
    } catch (err) {
      if (location.protocol !== 'file:' && !base) throw err;
    }
  }
  // LocalStorage fallback
  const id = `ITI-PB-${Math.floor(100000 + Math.random() * 900000)}`;
  const created = normalizeStudentRecord({ id, timestamp: nowIso, submissionDate, state: 'PUNJAB', ...payload });
  allStudents.unshift(created);
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(allStudents));
  return created;
}

async function deleteStudentRecord(id) {
  const base = getApiBase();
  if (!_usingLocalFallback) {
    if (base.includes('script.google.com')) {
      await fetch(base, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'delete', id }) });
    } else {
      const res = await fetch(`${base}/api/students/${encodeURIComponent(id)}`, { method: 'DELETE', headers: authHeaders() });
      if (!res.ok) throw new Error('Delete failed');
    }
  }
  allStudents = allStudents.filter(s => s.id !== id);
  if (_usingLocalFallback) {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(allStudents));
  }
}

async function updateStudentRecord(id, updates) {
  const base = getApiBase();
  if (!_usingLocalFallback) {
    if (isCloudGas(base)) {
      const sendUpdates = { ...updates };
      if (sendUpdates.photoBase64) {
        sendUpdates.photoBase64 = await fitDataUrlUnderLimit(sendUpdates.photoBase64, 450000);
      }
      let json = await gasPostJson(base, { action: 'update', id, ...sendUpdates });
      if (json.status !== 'success' && sendUpdates.photoBase64) {
        sendUpdates.photoBase64 = await fitDataUrlUnderLimit(sendUpdates.photoBase64, 38000);
        json = await gasPostJson(base, { action: 'update', id, ...sendUpdates });
      }
      if (json.status !== 'success') throw new Error(json.message || 'Update failed');
      const idx = allStudents.findIndex(s => s.id === id);
      if (idx !== -1) allStudents[idx] = { ...allStudents[idx], ...sendUpdates };
      return allStudents[idx];
    }
    const res = await fetch(`${base}/api/students/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(updates)
    });
    const json = await res.json();
    if (!res.ok || json.status !== 'success') throw new Error(json.message || 'Update failed');
    const updated = json.student;
    const idx = allStudents.findIndex(s => s.id === id);
    if (idx !== -1) allStudents[idx] = updated;
    return updated;
  }
  const idx = allStudents.findIndex(s => s.id === id);
  if (idx === -1) throw new Error('Student not found');
  allStudents[idx] = { ...allStudents[idx], ...updates };
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(allStudents));
  return allStudents[idx];
}

// ── INITIALIZATION ──────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  await loadItiColleges();
  populateFormDropdowns();
  populateFilterDropdowns();
  updateFormSubmissionDateBadge();
  initPhotoDropzone();
  attachLiveValidation();

  // Tab switch listeners
  document.getElementById('home-tab')?.addEventListener('shown.bs.tab', () => loadDashboard());
  document.getElementById('classify-tab')?.addEventListener('shown.bs.tab', () => initClassificationView());
  document.getElementById('admin-tab')?.addEventListener('shown.bs.tab', () => renderAdminTable());
  document.getElementById('itis-tab')?.addEventListener('shown.bs.tab', () => renderItiDirectory());
  document.getElementById('settings-tab')?.addEventListener('shown.bs.tab', () => loadAdminSettingsView());

  if (adminToken) {
    unlockAdminTabs(false);
  }
  await loadHighlights();
  await loadDashboard(true);
});

function getActiveItiList() {
  return window.ITI_MASTER_DATA || window.DEFAULT_PUNJAB_ITIS || [];
}

function itiRecordKey(item) {
  return `${String(item?.district || '').trim().toUpperCase()}||${String(item?.itiName || '').trim().toLowerCase()}`;
}

function getRemovedDefaultItiKeys() {
  try {
    const arr = JSON.parse(localStorage.getItem(REMOVED_DEFAULT_ITIS_KEY) || '[]');
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function mergeDefaultItisIntoList(list) {
  const removed = getRemovedDefaultItiKeys();
  const defaults = (window.DEFAULT_PUNJAB_ITIS || []).filter(d => !removed.has(itiRecordKey(d)));
  return mergeItiLists(Array.isArray(list) ? list : [], defaults, false).merged;
}

async function loadItiColleges() {
  const base = getApiBase();
  if (isCloudGas(base)) {
    try {
      const res = await fetch(`${base}?action=listItis`, { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        if (json && json.status === 'success' && Array.isArray(json.itis)) {
          const merged = mergeDefaultItisIntoList(json.itis);
          window.ITI_MASTER_DATA = merged;
          localStorage.setItem(ITI_COLLEGES_STORAGE_KEY, JSON.stringify(merged));
          return merged;
        }
      }
    } catch (e) { /* fall back to local cache / default */ }
  } else if (isLocalServer()) {
    try {
      const res = await fetch(`${base}/api/itis`);
      if (res.ok) {
        const list = await res.json();
        if (Array.isArray(list)) {
          const merged = mergeDefaultItisIntoList(list);
          window.ITI_MASTER_DATA = merged;
          localStorage.setItem(ITI_COLLEGES_STORAGE_KEY, JSON.stringify(merged));
          return merged;
        }
      }
    } catch (e) { /* fall back to local cache / default */ }
  }
  try {
    const saved = JSON.parse(localStorage.getItem(ITI_COLLEGES_STORAGE_KEY) || 'null');
    if (Array.isArray(saved) && saved.length) {
      const merged = mergeDefaultItisIntoList(saved);
      window.ITI_MASTER_DATA = merged;
      return merged;
    }
  } catch (e) { /* ignore parse error */ }
  window.ITI_MASTER_DATA = mergeDefaultItisIntoList([]);
  return window.ITI_MASTER_DATA;
}

function populateItiSelectForDistrict(dist) {
  const itiSel = document.getElementById('itiSelect');
  if (!itiSel) return;
  const prevVal = itiSel.value;
  itiSel.innerHTML = '<option value="">— Select ITI College —</option>';
  const allItis = getActiveItiList();
  const list = dist ? allItis.filter(i => i.district === dist) : allItis;
  list.forEach(i => {
    const label = dist ? `${i.itiName} (${i.itiType})` : `${i.itiName} — ${i.district}`;
    itiSel.insertAdjacentHTML('beforeend', `<option value="${escapeHtml(i.itiName)}" data-district="${escapeHtml(i.district)}" data-type="${escapeHtml(i.itiType)}">${escapeHtml(label)}</option>`);
  });
  itiSel.insertAdjacentHTML('beforeend', '<option value="__OTHER__">Other / Custom ITI Name</option>');
  itiSel.disabled = false;
  if (prevVal && Array.from(itiSel.options).some(o => o.value === prevVal)) {
    itiSel.value = prevVal;
  }
}

function refreshFormDistrictAndItiOptions() {
  const dSel = document.getElementById('districtSelect');
  if (!dSel) return;
  const prevDist = dSel.value;
  const activeList = getActiveItiList();
  const activeDistSet = new Set(activeList.map(i => String(i.district || '').toUpperCase()));
  const allDists = window.PUNJAB_DISTRICTS || [];
  const listedDists = allDists.filter(d => activeDistSet.has(d));
  activeDistSet.forEach(d => { if (d && !listedDists.includes(d)) listedDists.push(d); });
  const otherDists = allDists.filter(d => !activeDistSet.has(d));

  dSel.innerHTML = '<option value="">— Select District —</option>';
  if (listedDists.length) {
    const og1 = document.createElement('optgroup');
    og1.label = 'Listed ITI Districts';
    listedDists.forEach(d => {
      const opt = document.createElement('option');
      opt.value = d; opt.textContent = d;
      og1.appendChild(opt);
    });
    dSel.appendChild(og1);
  }
  if (otherDists.length) {
    const og2 = document.createElement('optgroup');
    og2.label = 'Other Punjab Districts';
    otherDists.forEach(d => {
      const opt = document.createElement('option');
      opt.value = d; opt.textContent = d;
      og2.appendChild(opt);
    });
    dSel.appendChild(og2);
  }
  if (prevDist) dSel.value = prevDist;
  populateItiSelectForDistrict(dSel.value);
  populateHighlightItiSelect();
  const heroItis = document.getElementById('heroStatItis');
  if (heroItis) heroItis.textContent = activeList.length;
}

// ── DROPDOWNS SETUP ─────────────────────────────────────────────
function populateFormDropdowns() {
  populateDobDropdowns('dobDay', 'dobMonth', 'dobYear');
  populateDobDropdowns('editDobDay', 'editDobMonth', 'editDobYear');
  refreshFormDistrictAndItiOptions();

  const dSel = document.getElementById('districtSelect');
  const tSel = document.getElementById('tradeSelect');
  if (tSel && tSel.options.length <= 1) {
    (window.ITI_TRADES || []).forEach(t => {
      tSel.insertAdjacentHTML('beforeend', `<option value="${t.name}" data-code="${t.code}" data-sector="${t.sector}">${t.name} (${t.duration})</option>`);
    });
  }

  dSel?.addEventListener('change', e => {
    const customWrap = document.getElementById('customItiWrap');
    customWrap?.classList.add('d-none');
    populateItiSelectForDistrict(e.target.value);
  });

  document.getElementById('itiSelect')?.addEventListener('change', e => {
    const opt = e.target.selectedOptions[0];
    const customWrap = document.getElementById('customItiWrap');
    if (e.target.value === '__OTHER__') {
      customWrap?.classList.remove('d-none');
    } else {
      customWrap?.classList.add('d-none');
      if (opt?.dataset?.district && dSel && dSel.value !== opt.dataset.district) {
        dSel.value = opt.dataset.district;
        setFieldState('districtSelect', 'err-district', true);
      }
      if (opt?.dataset?.type) {
        document.getElementById('itiType').value = opt.dataset.type;
      }
    }
  });
}

function populateFilterDropdowns() {
  const districts = window.PUNJAB_DISTRICTS || [];
  const trades = window.ITI_TRADES || [];
  ['cfDistrict', 'adminDistrictFilter', 'itiDistrictFilter', 'editDistrict', 'addItiDistrict', 'pasteItiDistrict'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    districts.forEach(d => el.insertAdjacentHTML('beforeend', `<option value="${d}">${d}</option>`));
  });
  ['cfTrade', 'adminTradeFilter'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    trades.forEach(t => el.insertAdjacentHTML('beforeend', `<option value="${t.name}">${t.code} — ${t.name}</option>`));
  });
  const editTrade = document.getElementById('editTrade');
  if (editTrade) {
    trades.forEach(t => editTrade.insertAdjacentHTML('beforeend', `<option value="${t.name}" data-code="${t.code}" data-sector="${t.sector}">${t.code} — ${t.name}</option>`));
  }
}

// ── PROFILE PHOTO (UPLOAD ANY SIZE + LIVE CAMERA CAPTURE) ──
let capturedPhotoBase64 = '';
let cameraStream = null;

function setProfilePhoto(dataUrl, label) {
  capturedPhotoBase64 = dataUrl || '';
  const prevEl = document.getElementById('photoPreview');
  const nameEl = document.getElementById('uploadName');
  const emptyEl = document.getElementById('noPhotoLabel');
  const clearBtn = document.getElementById('clearPhotoBtn');
  const editBtn = document.getElementById('editPhotoBtn');
  const previewCard = document.getElementById('photoPreviewCard');
  const errPhoto = document.getElementById('err-photo');

  if (capturedPhotoBase64) {
    if (prevEl) { prevEl.src = capturedPhotoBase64; prevEl.style.display = 'block'; }
    if (nameEl) { nameEl.textContent = label || '✅ Profile photo ready'; nameEl.style.display = 'block'; }
    if (emptyEl) emptyEl.classList.add('d-none');
    if (clearBtn) clearBtn.classList.remove('d-none');
    if (editBtn) editBtn.classList.remove('d-none');
    if (previewCard) { previewCard.classList.remove('is-invalid'); previewCard.classList.add('is-valid'); }
    if (errPhoto) errPhoto.classList.add('hidden');
  } else {
    if (prevEl) { prevEl.removeAttribute('src'); prevEl.style.display = 'none'; }
    if (nameEl) { nameEl.textContent = ''; nameEl.style.display = 'none'; }
    if (emptyEl) emptyEl.classList.remove('d-none');
    if (clearBtn) clearBtn.classList.add('d-none');
    if (editBtn) editBtn.classList.add('d-none');
    if (previewCard) previewCard.classList.remove('is-valid', 'is-invalid');
  }
}

function openProfilePhotoEditor() {
  if (!capturedPhotoBase64) return alert('Please upload or capture a photo first.');
  openPhotoEditor(capturedPhotoBase64, { maxDim: 500, aspect: 'orig' }, editedUrl => {
    setProfilePhoto(editedUrl, '🎨 Edited profile photo');
  });
}

function clearProfilePhoto() {
  const input = document.getElementById('photoInput');
  if (input) input.value = '';
  setProfilePhoto('', '');
}

function compressImageSourceToDataUrl(sourceEl, maxDim = 400, quality = 0.82) {
  const w = sourceEl.videoWidth || sourceEl.naturalWidth || sourceEl.width;
  const h = sourceEl.videoHeight || sourceEl.naturalHeight || sourceEl.height;
  if (!w || !h) return '';
  const scale = Math.min(1, maxDim / Math.max(w, h));
  const canvas = document.getElementById('cameraCanvas') || document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d');
  ctx.drawImage(sourceEl, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

function compressUploadedFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read uploaded photo.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => resolve(compressImageSourceToDataUrl(img) || reader.result);
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function initPhotoDropzone() {
  const input = document.getElementById('photoInput');
  const zone = document.getElementById('photoZone');
  if (!input || !zone) return;

  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      alert('Please select a valid image file (JPG, PNG, WebP, etc.).');
      input.value = '';
      return;
    }
    try {
      const compressed = await compressUploadedFile(file);
      const sizeLabel = file.size >= 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.max(1, Math.round(file.size / 1024))} KB`;
      setProfilePhoto(compressed, `✅ ${file.name} (${sizeLabel})`);
    } catch (err) {
      alert(err.message || 'Unable to process image.');
      input.value = '';
    }
  });

  zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('dragover'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('dragover'));
  zone.addEventListener('drop', e => {
    e.preventDefault();
    zone.classList.remove('dragover');
    if (e.dataTransfer.files.length) {
      input.files = e.dataTransfer.files;
      input.dispatchEvent(new Event('change'));
    }
  });
}

async function startCamera() {
  const statusEl = document.getElementById('cameraStatus');
  const video = document.getElementById('cameraVideo');
  const openBtn = document.getElementById('openCamBtn');
  const snapBtn = document.getElementById('snapCamBtn');
  const closeBtn = document.getElementById('closeCamBtn');

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    if (statusEl) statusEl.textContent = 'Camera is not supported in this browser or context. Please upload a photograph instead.';
    alert('Camera access requires HTTPS or localhost in a supported browser. You can still upload a photograph directly.');
    return;
  }

  try {
    stopCamera();
    if (statusEl) statusEl.textContent = 'Starting camera... please allow access.';
    cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    if (video) {
      video.srcObject = cameraStream;
      video.style.display = 'block';
      await video.play();
    }
    openBtn?.classList.add('d-none');
    snapBtn?.classList.remove('d-none');
    closeBtn?.classList.remove('d-none');
    if (statusEl) statusEl.textContent = 'Camera live! Click "Capture Photo" to take profile photo.';
  } catch (err) {
    stopCamera();
    if (statusEl) statusEl.textContent = `Camera unavailable (${err.message || 'permission denied'}). Use photograph upload instead.`;
  }
}

function captureCameraPhoto() {
  const video = document.getElementById('cameraVideo');
  const statusEl = document.getElementById('cameraStatus');
  if (!video || !cameraStream || !video.videoWidth) {
    if (statusEl) statusEl.textContent = 'Camera feed is still loading. Try again in a moment.';
    return;
  }
  const dataUrl = compressImageSourceToDataUrl(video, 400, 0.84);
  if (dataUrl) {
    const input = document.getElementById('photoInput');
    if (input) input.value = '';
    setProfilePhoto(dataUrl, '📸 Captured live camera selfie');
    if (statusEl) statusEl.textContent = 'Selfie snapped! Click "Capture Photo" to retake or "Close" to finish.';
  }
}

function stopCamera() {
  if (cameraStream) {
    cameraStream.getTracks().forEach(track => track.stop());
    cameraStream = null;
  }
  const video = document.getElementById('cameraVideo');
  if (video) {
    video.srcObject = null;
    video.style.display = 'none';
  }
  document.getElementById('openCamBtn')?.classList.remove('d-none');
  document.getElementById('snapCamBtn')?.classList.add('d-none');
  document.getElementById('closeCamBtn')?.classList.add('d-none');
  const statusEl = document.getElementById('cameraStatus');
  if (statusEl) statusEl.textContent = 'Click "Open Camera" to take a live profile photo.';
}

// ── FORM VALIDATION & SUBMISSION ────────────────────────────────
function setFieldState(inputId, errId, isValid) {
  const el = document.getElementById(inputId);
  const err = document.getElementById(errId);
  if (!el) return isValid;
  el.classList.remove('is-valid', 'is-invalid');
  el.classList.add(isValid ? 'is-valid' : 'is-invalid');
  if (err) err.classList.toggle('hidden', isValid);
  return isValid;
}

function updateStepProgress(stepNum) {
  for (let i = 1; i <= 5; i++) {
    const el = document.getElementById('step' + i);
    if (!el) continue;
    el.classList.remove('active', 'done');
    if (i < stepNum) el.classList.add('done');
    if (i === stepNum) el.classList.add('active');
  }
}

function attachLiveValidation() {
  document.getElementById('tradeSelect')?.addEventListener('change', () => updateStepProgress(2));
  document.getElementById('studentName')?.addEventListener('input', () => updateStepProgress(3));
  document.getElementById('mobile')?.addEventListener('input', e => {
    e.target.value = e.target.value.replace(/\D/g, '');
    updateStepProgress(4);
  });
  document.getElementById('aadhaar')?.addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, ''); });
  document.getElementById('apaarNo')?.addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, ''); });
  document.getElementById('editAadhaar')?.addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, ''); });
  document.getElementById('editApaarNo')?.addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, ''); });
  document.getElementById('pinCode')?.addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, ''); });

  document.getElementById('studentForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    if (!validateStudentForm()) return;

    const btn = document.getElementById('submitBtn');
    btn.disabled = true;
    btn.textContent = '⏳ Saving Student Record...';

    try {
      const photoBase64 = capturedPhotoBase64 || '';

      const itiSel = document.getElementById('itiSelect');
      const itiName = itiSel.value === '__OTHER__'
        ? document.getElementById('customItiName').value.trim()
        : itiSel.value;

      const tradeSel = document.getElementById('tradeSelect');
      const tradeOpt = tradeSel.selectedOptions[0];

      const payload = {
        district: document.getElementById('districtSelect').value,
        itiName,
        itiCode: '',
        itiType: document.getElementById('itiType').value,
        tradeCode: tradeOpt?.dataset?.code || '',
        tradeName: tradeSel.value,
        tradeSector: tradeOpt?.dataset?.sector || '',
        session: document.getElementById('sessionSelect').value,
        batch: document.getElementById('batchSelect').value,
        name: document.getElementById('studentName').value.trim(),
        fatherName: document.getElementById('fatherName').value.trim(),
        motherName: document.getElementById('motherName').value.trim(),
        dob: getDobFromDropdowns('dobDay', 'dobMonth', 'dobYear'),
        gender: document.getElementById('gender').value,
        category: document.getElementById('category').value,
        aadhaar: document.getElementById('aadhaar').value.trim(),
        prnNo: document.getElementById('prnNo').value.trim(),
        apaarNo: document.getElementById('apaarNo').value.trim(),
        areaType: document.getElementById('areaType').value,
        careerGoal: document.getElementById('careerGoal').value,
        mobile: document.getElementById('mobile').value.trim(),
        email: document.getElementById('email').value.trim(),
        pinCode: document.getElementById('pinCode').value.trim(),
        address: document.getElementById('address').value.trim(),
        photoBase64,
        sigBase64: '',
        submissionDate: formatSubmissionDate(new Date())
      };

      const created = await createStudentRecord(payload);
      lastCreatedStudent = created;

      document.getElementById('successId').textContent = created.id;
      const successBatchEl = document.getElementById('successBatch');
      if (successBatchEl) successBatchEl.textContent = created.batch || '—';
      const successDateEl = document.getElementById('successDate');
      if (successDateEl) successDateEl.textContent = getStudentSubmissionDateTime(created);
      document.getElementById('successPdfBtn').onclick = () => downloadPDF(created.id, created);
      document.getElementById('successScreen').style.display = 'flex';
      launchConfetti();

      // Reset form cleanly
      document.getElementById('studentForm').reset();
      document.querySelectorAll('.is-valid, .is-invalid').forEach(el => el.classList.remove('is-valid', 'is-invalid'));
      populateItiSelectForDistrict('');
      document.getElementById('customItiWrap').classList.add('d-none');
      stopCamera();
      clearProfilePhoto();
      updateFormSubmissionDateBadge();
      updateStepProgress(1);

      // Refresh dashboards in background
      loadDashboard(false);
    } catch (err) {
      alert('Unable to save student record: ' + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = '🚀 Submit Student Details';
    }
  });
}

function validateStudentForm() {
  let ok = true;
  const dist = document.getElementById('districtSelect').value;
  if (!setFieldState('districtSelect', 'err-district', !!dist)) ok = false;

  const itiVal = document.getElementById('itiSelect').value;
  if (!setFieldState('itiSelect', 'err-iti', !!itiVal)) ok = false;
  if (itiVal === '__OTHER__') {
    const customIti = document.getElementById('customItiName').value.trim();
    if (!setFieldState('customItiName', 'err-customIti', customIti.length >= 3)) ok = false;
  }

  if (!setFieldState('tradeSelect', 'err-trade', !!document.getElementById('tradeSelect').value)) ok = false;
  if (!setFieldState('sessionSelect', 'err-session', !!document.getElementById('sessionSelect').value)) ok = false;
  if (!setFieldState('batchSelect', 'err-batch', !!document.getElementById('batchSelect').value)) ok = false;

  const sName = document.getElementById('studentName').value.trim();
  if (!setFieldState('studentName', 'err-name', sName.length >= 3 && /^[a-zA-Z\s.'-]+$/.test(sName))) ok = false;

  const fName = document.getElementById('fatherName').value.trim();
  if (!setFieldState('fatherName', 'err-father', fName.length >= 3 && /^[a-zA-Z\s.'-]+$/.test(fName))) ok = false;

  const mName = document.getElementById('motherName').value.trim();
  if (!setFieldState('motherName', 'err-mother', mName.length >= 3 && /^[a-zA-Z\s.'-]+$/.test(mName))) ok = false;

  const dobVal = getDobFromDropdowns('dobDay', 'dobMonth', 'dobYear');
  const dobOk = !!dobVal;
  ['dobDay', 'dobMonth', 'dobYear'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.classList.remove('is-valid', 'is-invalid');
      el.classList.add(dobOk ? 'is-valid' : 'is-invalid');
    }
  });
  const errDob = document.getElementById('err-dob');
  if (errDob) errDob.classList.toggle('hidden', dobOk);
  if (!dobOk) ok = false;

  if (!setFieldState('gender', 'err-gender', !!document.getElementById('gender').value)) ok = false;
  if (!setFieldState('category', 'err-category', !!document.getElementById('category').value)) ok = false;

  const aadhaar = document.getElementById('aadhaar').value.trim();
  if (!setFieldState('aadhaar', 'err-aadhaar', /^[0-9]{12}$/.test(aadhaar))) ok = false;

  const prnNo = document.getElementById('prnNo').value.trim();
  if (!setFieldState('prnNo', 'err-prn', prnNo.length >= 5 && /^[a-zA-Z0-9-]+$/.test(prnNo))) ok = false;

  const apaar = document.getElementById('apaarNo').value.trim();
  if (!setFieldState('apaarNo', 'err-apaar', /^[0-9]{12}$/.test(apaar))) ok = false;

  if (!setFieldState('areaType', 'err-area', !!document.getElementById('areaType').value)) ok = false;
  if (!setFieldState('careerGoal', 'err-career', !!document.getElementById('careerGoal').value)) ok = false;

  const mob = document.getElementById('mobile').value.trim();
  if (!setFieldState('mobile', 'err-mobile', /^[6-9][0-9]{9}$/.test(mob))) ok = false;

  const email = document.getElementById('email').value.trim();
  if (!setFieldState('email', 'err-email', /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) ok = false;

  const pinCode = document.getElementById('pinCode').value.trim();
  if (!setFieldState('pinCode', 'err-pin', /^[0-9]{6}$/.test(pinCode))) ok = false;

  const addr = document.getElementById('address').value.trim();
  if (!setFieldState('address', 'err-address', addr.length >= 8)) ok = false;

  const photoOk = !!capturedPhotoBase64;
  const previewCard = document.getElementById('photoPreviewCard');
  const errPhoto = document.getElementById('err-photo');
  if (previewCard) {
    previewCard.classList.remove('is-valid', 'is-invalid');
    previewCard.classList.add(photoOk ? 'is-valid' : 'is-invalid');
  }
  if (errPhoto) errPhoto.classList.toggle('hidden', photoOk);
  if (!photoOk) ok = false;

  const banner = document.getElementById('validationBanner');
  banner.classList.toggle('show', !ok);
  if (!ok) {
    const firstErr = document.querySelector('.is-invalid');
    if (firstErr) firstErr.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  return ok;
}

function launchConfetti() {
  const c = document.getElementById('confettiContainer');
  if (!c) return;
  c.innerHTML = '';
  const colors = ['#3b82f6', '#fef08a', '#ec4899', '#f9a8d4', '#ffffff'];
  for (let i = 0; i < 65; i++) {
    const p = document.createElement('div');
    p.className = 'confetti-piece';
    const size = Math.random() * 10 + 6;
    p.style.cssText = `left:${Math.random() * 100}%;width:${size}px;height:${size}px;background:${colors[i % colors.length]};border-radius:${i % 2 ? '50%' : '2px'};animation-duration:${Math.random() * 2 + 2}s;animation-delay:${Math.random()}s;`;
    c.appendChild(p);
  }
  setTimeout(() => { c.innerHTML = ''; }, 4500);
}

function resetAndRegisterAgain() {
  document.getElementById('successScreen').style.display = 'none';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function closeSuccessAndClassify() {
  document.getElementById('successScreen').style.display = 'none';
  switchTab('classify-tab');
}

// ── HOME DASHBOARD & ANALYTICS ──────────────────────────────────
async function loadDashboard(force = false) {
  const data = await fetchStudents(force);
  renderDashboard(data);
}

function renderDashboard(data) {
  const total = data.length;
  const distCounts = countBy(data, 'district');
  const tradeCounts = countBy(data, 'tradeName');
  const itiCounts = countBy(data, 'itiName');
  const catCounts = countBy(data, 'category');
  const female = data.filter(s => (s.gender || '').toLowerCase() === 'female').length;
  const rural = data.filter(s => (s.areaType || '').toLowerCase() === 'rural').length;

  document.getElementById('heroStatStudents').textContent = total;
  document.getElementById('heroStatItis').textContent = getActiveItiList().length;
  document.getElementById('kpiTotalVal').textContent = total;
  document.getElementById('kpiDistrictsVal').textContent = Object.keys(distCounts).length;
  document.getElementById('kpiTradesVal').textContent = Object.keys(tradeCounts).length;
  document.getElementById('kpiItisVal').textContent = Object.keys(itiCounts).length;
  document.getElementById('kpiFemaleVal').textContent = female;
  document.getElementById('kpiRuralVal').textContent = rural;

  if (window.Chart) {
    Object.values(_dashCharts).forEach(ch => ch.destroy());
    _dashCharts = {};

    const tradeSorted = Object.entries(tradeCounts).sort((a, b) => b[1] - a[1]).slice(0, 8);
    _dashCharts.trade = new Chart(document.getElementById('chartTrade'), {
      type: 'bar',
      data: {
        labels: tradeSorted.map(([k]) => k.length > 22 ? k.slice(0, 20) + '…' : k),
        datasets: [{ label: 'Students', data: tradeSorted.map(([, v]) => v), backgroundColor: '#60a5fa', borderRadius: 6 }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: true, ticks: { stepSize: 1, color: 'rgba(255,255,255,0.75)' }, grid: { color: 'rgba(255,255,255,0.1)' } },
          x: { ticks: { color: 'rgba(255,255,255,0.78)', font: { size: 10.5 } }, grid: { display: false } }
        }
      }
    });

    const distSorted = Object.entries(distCounts).sort((a, b) => b[1] - a[1]).slice(0, 10);
    _dashCharts.district = new Chart(document.getElementById('chartDistrict'), {
      type: 'bar',
      data: {
        labels: distSorted.map(d => d[0]),
        datasets: [{
          label: 'Students',
          data: distSorted.map(d => d[1]),
          backgroundColor: ['#ec4899', '#60a5fa', '#fde047', '#f472b6', '#38bdf8', '#fef08a', '#db2777', '#3b82f6', '#f9a8d4', '#93c5fd'],
          borderRadius: 5
        }]
      },
      options: {
        indexAxis: 'y', responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { beginAtZero: true, ticks: { stepSize: 1, color: 'rgba(255,255,255,0.75)' }, grid: { color: 'rgba(255,255,255,0.1)' } },
          y: { ticks: { color: 'rgba(255,255,255,0.82)', font: { size: 11 } }, grid: { display: false } }
        }
      }
    });

    _dashCharts.category = new Chart(document.getElementById('chartCategory'), {
      type: 'doughnut',
      data: {
        labels: Object.keys(catCounts),
        datasets: [{ data: Object.values(catCounts), backgroundColor: ['#60a5fa', '#ec4899', '#fde047', '#f9a8d4', '#38bdf8', '#fef08a'], borderWidth: 2, borderColor: 'rgba(255,255,255,0.2)' }]
      },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: '62%',
        plugins: { legend: { position: 'bottom', labels: { color: 'rgba(255,255,255,0.85)', font: { size: 11.5 } } } }
      }
    });

    const male = data.filter(s => (s.gender || '').toLowerCase() === 'male').length;
    const urban = data.filter(s => (s.areaType || '').toLowerCase() === 'urban').length;
    _dashCharts.gender = new Chart(document.getElementById('chartGender'), {
      type: 'bar',
      data: {
        labels: ['Male', 'Female', 'Rural', 'Urban'],
        datasets: [{
          label: 'Count',
          data: [male, female, rural, urban],
          backgroundColor: ['#60a5fa', '#ec4899', '#fde047', '#f9a8d4'],
          borderRadius: 8
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: true, ticks: { stepSize: 1, color: 'rgba(255,255,255,0.75)' }, grid: { color: 'rgba(255,255,255,0.1)' } },
          x: { ticks: { color: 'rgba(255,255,255,0.85)' }, grid: { display: false } }
        }
      }
    });
  }

  // District Leaderboard
  const allDist = Object.entries(distCounts).sort((a, b) => b[1] - a[1]);
  const maxCnt = allDist[0]?.[1] || 1;
  document.getElementById('districtLeaderboard').innerHTML = allDist.map(([dist, cnt], idx) => {
    const pct = Math.round((cnt / maxCnt) * 100);
    const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}`;
    return `
      <tr onclick="jumpToClassifyDistrict('${escapeHtml(dist)}')" style="cursor:pointer; border-bottom:1px solid rgba(255,255,255,0.06);" onmouseover="this.style.background='rgba(236,72,153,0.14)'" onmouseout="this.style.background='transparent'">
        <td style="padding:10px 14px; text-align:center; color:#fef08a; font-weight:700;">${medal}</td>
        <td style="padding:10px 14px; font-weight:700; color:#fff;">${escapeHtml(dist)}</td>
        <td style="padding:10px 14px; text-align:right; font-weight:800; color:#f9a8d4;">${cnt}</td>
        <td style="padding:10px 16px; min-width:150px;">
          <div style="background:rgba(255,255,255,0.12); border-radius:20px; height:8px; overflow:hidden;">
            <div style="height:100%; width:${pct}%; background:linear-gradient(90deg,#60a5fa,#fef08a,#ec4899); border-radius:20px;"></div>
          </div>
        </td>
      </tr>`;
  }).join('');

  // Map Trade Filter Pills
  const tradeBar = document.getElementById('mapTradeBar');
  if (tradeBar) {
    tradeBar.querySelectorAll('[data-trade]:not([data-trade="ALL"])').forEach(el => el.remove());
    const topTrades = Object.entries(countBy(data, 'tradeCode')).sort((a, b) => b[1] - a[1]).slice(0, 10);
    topTrades.forEach(([tCode, cnt]) => {
      if (!tCode || tCode === 'Not Specified') return;
      const btn = document.createElement('button');
      btn.className = 'map-batch-btn';
      btn.setAttribute('data-trade', tCode);
      btn.textContent = `${tCode} (${cnt})`;
      btn.onclick = () => filterMapByTrade(tCode);
      tradeBar.appendChild(btn);
    });
  }

  updatePunjabMap(distCounts);
}

function filterMapByTrade(tradeCode) {
  document.querySelectorAll('#mapTradeBar .map-batch-btn').forEach(btn => {
    btn.classList.toggle('map-batch-active', btn.getAttribute('data-trade') === tradeCode);
  });
  document.getElementById('mapFilterLabel').textContent = tradeCode === 'ALL' ? 'Showing: All Trades' : `Showing Trade: ${tradeCode}`;
  const subset = tradeCode === 'ALL' ? allStudents : allStudents.filter(s => s.tradeCode === tradeCode);
  updatePunjabMap(countBy(subset, 'district'));
}

function jumpToClassifyDistrict(dist) {
  switchTab('classify-tab');
  setTimeout(() => {
    const cfDist = document.getElementById('cfDistrict');
    if (cfDist) {
      cfDist.value = dist;
      applyClassification();
    }
  }, 120);
}

// ── PUNJAB 23-DISTRICT LEAFLET MAP ──────────────────────────────
(function initPunjabMap() {
  function resolveDistrictName(rawName) {
    if (!rawName) return '';
    const c = rawName.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (c.includes('sasnagar') || c.includes('mohali') || c.includes('sahibzada')) return 'S.A.S NAGAR';
    if (c.includes('muktsar') || c.includes('mukatsar')) return 'SRI MUKATSAR SAHIB';
    if (c.includes('sbsnagar') || c.includes('shahidbhagat') || c.includes('shaheedbhagat') || c.includes('nawanshahr')) return 'SBS NAGAR';
    if (c.includes('rupnagar') || c.includes('ropar')) return 'RUPNAGAR';
    if (c.includes('tarntaran') || c.includes('tarantaran')) return 'TARN TARAN';
    if (c.includes('ferozepur') || c.includes('firozpur')) return 'FEROZEPUR';
    if (c.includes('fatehgarh')) return 'FATEHGARH SAHIB';
    return rawName.trim().toUpperCase();
  }

  let _pbMap = null, _geoLayer = null, _geoData = null;

  function getColor(count, maxVal) {
    if (!count) return '#ffffff';
    const ratio = count / Math.max(maxVal, 1);
    if (ratio > 0.75) return '#f47920';
    if (ratio > 0.4) return '#38bdf8';
    return '#7dd3fc';
  }

  window.updatePunjabMap = async function (districtCounts) {
    if (!window.L) return;
    if (!_pbMap) {
      _pbMap = L.map('punjabDistrictMap', {
        zoomControl: true, attributionControl: false, scrollWheelZoom: false
      });
      _pbMap.zoomControl.setPosition('topright');
    }
    if (!_geoData) {
      try {
        const res = await fetch('punjab_districts.geojson');
        _geoData = await res.json();
      } catch (e) {
        console.warn('GeoJSON load failed:', e);
        return;
      }
    }
    if (_geoLayer) _pbMap.removeLayer(_geoLayer);

    const maxVal = Math.max(...Object.values(districtCounts), 1);
    _geoLayer = L.geoJSON(_geoData, {
      style: f => {
        const raw = f.properties.district || f.properties.dtname || '';
        const cnt = districtCounts[resolveDistrictName(raw)] || 0;
        return {
          color: '#1a2d6b', weight: cnt > 0 ? 2 : 1,
          fillColor: getColor(cnt, maxVal), fillOpacity: cnt > 0 ? 0.88 : 0.7
        };
      },
      onEachFeature: (f, layer) => {
        const raw = f.properties.district || f.properties.dtname || 'Unknown';
        const canon = resolveDistrictName(raw);
        const cnt = districtCounts[canon] || 0;
        layer.bindTooltip(
          `<div style="font-weight:800;font-size:12.5px;color:#ffb84d;">${escapeHtml(raw)}</div>` +
          `<div style="font-weight:700;font-size:14px;color:#fff;">${cnt} Student${cnt === 1 ? '' : 's'}</div>` +
          `<div style="font-size:10px;color:rgba(255,255,255,0.75);">Click to classify district</div>`,
          { sticky: true, className: 'raftaar-map-tooltip', direction: 'top' }
        );
        layer.on('mouseover', () => layer.setStyle({ weight: 3, color: '#fff', fillOpacity: 1 }));
        layer.on('mouseout', () => _geoLayer.resetStyle(layer));
        layer.on('click', () => jumpToClassifyDistrict(canon));
      }
    }).addTo(_pbMap);

    _pbMap.fitBounds(_geoLayer.getBounds(), { padding: [10, 10] });
    setTimeout(() => _pbMap.invalidateSize(), 200);
  };
})();

// ── CLASSIFICATION EXPLORER ENGINE ──────────────────────────────
const DIM_LABELS = {
  district: 'District',
  tradeName: 'Trade / Course',
  tradeCode: 'Trade Code',
  category: 'Social Category',
  gender: 'Gender',
  itiType: 'ITI Type',
  areaType: 'Area (Rural / Urban)',
  careerGoal: 'Career Goal',
  session: 'Session',
  batch: 'Batch',
  itiName: 'ITI Institute',
  submissionDate: 'Submission Date'
};

async function initClassificationView() {
  await fetchStudents();
  applyClassification();
}

function applyClassification() {
  const q = (document.getElementById('cfSearch')?.value || '').trim().toLowerCase();
  const dist = document.getElementById('cfDistrict')?.value || '';
  const trade = document.getElementById('cfTrade')?.value || '';
  const itiType = document.getElementById('cfItiType')?.value || '';
  const cat = document.getElementById('cfCategory')?.value || '';
  const gender = document.getElementById('cfGender')?.value || '';
  const area = document.getElementById('cfArea')?.value || '';
  const session = document.getElementById('cfSession')?.value || '';
  const batch = document.getElementById('cfBatch')?.value || '';
  const career = document.getElementById('cfCareer')?.value || '';
  const subDate = document.getElementById('cfSubmissionDate')?.value || '';

  filteredStudents = allStudents.filter(s => {
    if (dist && s.district !== dist) return false;
    if (trade && s.tradeName !== trade) return false;
    if (itiType && s.itiType !== itiType) return false;
    if (cat && s.category !== cat) return false;
    if (gender && s.gender !== gender) return false;
    if (area && s.areaType !== area) return false;
    if (session && s.session !== session) return false;
    if (batch && s.batch !== batch) return false;
    if (career && s.careerGoal !== career) return false;
    if (subDate && getSubmissionIsoDateKey(s) !== subDate) return false;
    if (q) {
      const hay = `${s.id} ${s.submissionDate} ${s.batch} ${s.name} ${s.fatherName} ${s.aadhaar} ${s.prnNo} ${s.apaarNo} ${s.mobile} ${s.district} ${s.itiName} ${s.tradeName} ${s.tradeCode}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  // Update KPI ribbon
  const total = filteredStudents.length;
  const distCnt = Object.keys(countBy(filteredStudents, 'district')).length;
  const itiCnt = Object.keys(countBy(filteredStudents, 'itiName')).length;
  const tradeCnt = Object.keys(countBy(filteredStudents, 'tradeName')).length;
  const femaleCnt = filteredStudents.filter(s => s.gender === 'Female').length;
  const ruralCnt = filteredStudents.filter(s => s.areaType === 'Rural').length;

  document.getElementById('ckTotal').textContent = total;
  document.getElementById('ckDistricts').textContent = total ? distCnt : 0;
  document.getElementById('ckItis').textContent = total ? itiCnt : 0;
  document.getElementById('ckTrades').textContent = total ? tradeCnt : 0;
  document.getElementById('ckFemalePct').textContent = total ? Math.round((femaleCnt / total) * 100) + '%' : '0%';
  document.getElementById('ckRuralPct').textContent = total ? Math.round((ruralCnt / total) * 100) + '%' : '0%';
  document.getElementById('classifyShowingText').textContent = `Showing ${total} of ${allStudents.length} student records`;

  if (currentClassifyMode === 'group') renderGroupSummaryView();
  else if (currentClassifyMode === 'matrix') renderMatrixView();
  else renderFilteredListView();
}

function resetClassificationFilters() {
  ['cfSearch', 'cfDistrict', 'cfTrade', 'cfItiType', 'cfCategory', 'cfGender', 'cfArea', 'cfSession', 'cfBatch', 'cfCareer', 'cfSubmissionDate'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  applyClassification();
}

function setClassifyMode(mode) {
  currentClassifyMode = mode;
  document.getElementById('modeGroupBtn').classList.toggle('active', mode === 'group');
  document.getElementById('modeMatrixBtn').classList.toggle('active', mode === 'matrix');
  document.getElementById('modeListBtn').classList.toggle('active', mode === 'list');

  document.getElementById('classifyGroupView').classList.toggle('d-none', mode !== 'group');
  document.getElementById('classifyMatrixView').classList.toggle('d-none', mode !== 'matrix');
  document.getElementById('classifyListView').classList.toggle('d-none', mode !== 'list');

  applyClassification();
}

function setGroupDim(dim) {
  currentGroupDim = dim;
  document.querySelectorAll('.dim-pill').forEach(p => p.classList.toggle('active', p.dataset.dim === dim));
  renderGroupSummaryView();
}

function renderGroupSummaryView() {
  const counts = countBy(filteredStudents, currentGroupDim);
  const rows = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const total = filteredStudents.length || 1;

  document.getElementById('groupDimColHeader').textContent = DIM_LABELS[currentGroupDim] || currentGroupDim;
  document.getElementById('groupChartTitle').textContent = `Distribution by ${DIM_LABELS[currentGroupDim] || currentGroupDim}`;

  const tbody = document.getElementById('groupSummaryBody');
  const tfoot = document.getElementById('groupSummaryFoot');

  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="text-center py-4 text-muted">No matching student records.</td></tr>';
    tfoot.innerHTML = '';
  } else {
    tbody.innerHTML = rows.map(([label, cnt], idx) => {
      const pct = ((cnt / total) * 100).toFixed(1);
      return `
        <tr>
          <td>${idx + 1}</td>
          <td><strong>${escapeHtml(label)}</strong></td>
          <td style="text-align:right; font-weight:800; color:var(--navy);">${cnt}</td>
          <td style="text-align:right; font-weight:600; color:var(--orange-dk);">${pct}%</td>
          <td>
            <div style="background:#e9eef8; border-radius:10px; height:8px; overflow:hidden;">
              <div style="height:100%; width:${pct}%; background:linear-gradient(90deg,#1a2d6b,#f47920);"></div>
            </div>
          </td>
        </tr>`;
    }).join('');
    tfoot.innerHTML = `<tr><td></td><td>TOTAL</td><td style="text-align:right;">${filteredStudents.length}</td><td style="text-align:right;">100%</td><td></td></tr>`;
  }

  if (window.Chart) {
    if (_classifyChart) _classifyChart.destroy();
    const topRows = rows.slice(0, 10);
    _classifyChart = new Chart(document.getElementById('classifyGroupChart'), {
      type: topRows.length <= 6 ? 'doughnut' : 'bar',
      data: {
        labels: topRows.map(r => r[0].length > 24 ? r[0].slice(0, 22) + '…' : r[0]),
        datasets: [{
          label: 'Students',
          data: topRows.map(r => r[1]),
          backgroundColor: ['#1a2d6b', '#f47920', '#2d8c3e', '#3b82f6', '#a855f7', '#eab308', '#0ea5e9', '#ef4444', '#14b8a6', '#f97316']
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: topRows.length <= 6, position: 'bottom' } }
      }
    });
  }
}

function buildMatrixData() {
  const rowKey = document.getElementById('matrixRowDim')?.value || 'district';
  const colKey = document.getElementById('matrixColDim')?.value || 'category';

  const rowVals = [...new Set(filteredStudents.map(s => s[rowKey] || 'Other'))].sort();
  const colVals = [...new Set(filteredStudents.map(s => s[colKey] || 'Other'))].sort();

  const matrix = {};
  rowVals.forEach(r => {
    matrix[r] = {};
    colVals.forEach(c => { matrix[r][c] = 0; });
  });
  filteredStudents.forEach(s => {
    const r = s[rowKey] || 'Other';
    const c = s[colKey] || 'Other';
    matrix[r][c] = (matrix[r][c] || 0) + 1;
  });

  return { rowKey, colKey, rowVals, colVals, matrix };
}

function renderMatrixView() {
  const { rowKey, rowVals, colVals, matrix } = buildMatrixData();
  const thead = document.getElementById('matrixHead');
  const tbody = document.getElementById('matrixBody');
  const tfoot = document.getElementById('matrixFoot');

  if (!filteredStudents.length) {
    thead.innerHTML = '';
    tbody.innerHTML = '<tr><td class="text-center py-4 text-muted">No matching data for cross-tabulation.</td></tr>';
    tfoot.innerHTML = '';
    return;
  }

  thead.innerHTML = `<tr><th>${escapeHtml(DIM_LABELS[rowKey] || rowKey)}</th>${colVals.map(c => `<th style="text-align:center;">${escapeHtml(c)}</th>`).join('')}<th style="text-align:right;">Row Total</th></tr>`;

  const colTotals = {};
  colVals.forEach(c => { colTotals[c] = 0; });

  tbody.innerHTML = rowVals.map(r => {
    let rowSum = 0;
    const cells = colVals.map(c => {
      const val = matrix[r][c] || 0;
      rowSum += val;
      colTotals[c] += val;
      return `<td style="text-align:center; ${val ? 'font-weight:700;color:var(--navy);' : 'color:#adb5bd;'}">${val}</td>`;
    }).join('');
    return `<tr><td><strong>${escapeHtml(r)}</strong></td>${cells}<td style="text-align:right; font-weight:800; color:var(--orange-dk);">${rowSum}</td></tr>`;
  }).join('');

  tfoot.innerHTML = `<tr><td>TOTAL</td>${colVals.map(c => `<td style="text-align:center;">${colTotals[c]}</td>`).join('')}<td style="text-align:right;">${filteredStudents.length}</td></tr>`;
}

function renderFilteredListView() {
  const tbody = document.getElementById('classifyListBody');
  if (!filteredStudents.length) {
    tbody.innerHTML = '<tr><td colspan="12" class="text-center py-4 text-muted">No students match the selected filters.</td></tr>';
    return;
  }
  tbody.innerHTML = filteredStudents.map((s, idx) => {
    const shownMob = adminToken ? escapeHtml(s.mobile || '—') : escapeHtml(maskMobile(s.mobile));
    const subDate = escapeHtml(getStudentSubmissionDate(s));
    const subDateTime = escapeHtml(getStudentSubmissionDateTime(s));
    return `
    <tr>
      <td>${idx + 1}</td>
      <td><span class="id-badge">${escapeHtml(s.id)}</span></td>
      <td title="${subDateTime}" style="white-space:nowrap;">${subDate}</td>
      <td><span class="badge bg-warning-subtle text-dark border border-warning-subtle">${escapeHtml(s.batch || '—')}</span></td>
      <td><strong>${escapeHtml(s.name)}</strong><br><small class="text-muted">S/o ${escapeHtml(s.fatherName)}</small></td>
      <td>${escapeHtml(s.district)}</td>
      <td style="max-width:190px;">${escapeHtml(s.itiName)}<br><small class="text-muted">${escapeHtml(s.itiType)}</small></td>
      <td>${escapeHtml(s.tradeCode || s.tradeName)}</td>
      <td>${escapeHtml(s.category)} / ${escapeHtml(s.gender)}</td>
      <td>${escapeHtml(s.prnNo || '—')} / ${escapeHtml(s.apaarNo || '—')}</td>
      <td>${shownMob}</td>
      <td style="text-align:center; white-space:nowrap;">
        <button class="btn-view" onclick="viewStudentModal('${escapeHtml(s.id)}')">👁 View</button>
        ${adminToken ? `<button class="btn-pdf" onclick="openEditModal('${escapeHtml(s.id)}')">✏️ Edit</button>` : ''}
      </td>
    </tr>`;
  }).join('');
}

// ── EXPORTS (EXCEL & CSV) ───────────────────────────────────────
function studentRowsForSheet(arr) {
  return [
    ['ID', 'Submission Date', 'Batch', 'District', 'ITI Name', 'ITI Type', 'Trade Code', 'Trade Name', 'Session', 'Student Name', "Father's Name", "Mother's Name", 'DOB (DD-MM-YYYY)', 'Gender', 'Category', 'Aadhaar', 'PRN No (SIDH)', 'APAAR No', 'Area', 'Career Goal', 'Mobile', 'Email', 'Address', 'PIN'],
    ...arr.map(s => [
      s.id, getStudentSubmissionDate(s), s.batch || '', s.district, s.itiName, s.itiType, s.tradeCode, s.tradeName, s.session,
      s.name, s.fatherName, s.motherName, formatDobDisplay(s.dob), s.gender, s.category,
      s.aadhaar, s.prnNo, s.apaarNo, s.areaType, s.careerGoal, s.mobile, s.email, s.address, s.pinCode
    ])
  ];
}

function exportClassifiedExcel() {
  if (!window.XLSX) return alert('Excel library still loading.');
  if (!filteredStudents.length) return alert('No matching records to export.');
  const wb = XLSX.utils.book_new();

  // Sheet 1: Active Group Summary
  const counts = countBy(filteredStudents, currentGroupDim);
  const sumRows = [
    [`Classified Summary by ${DIM_LABELS[currentGroupDim] || currentGroupDim}`],
    ['Group', 'Student Count', 'Share %'],
    ...Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v, ((v / filteredStudents.length) * 100).toFixed(1) + '%'])
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sumRows), 'Group Summary');

  // Sheet 2: 2D Matrix
  const { rowKey, rowVals, colVals, matrix } = buildMatrixData();
  const matRows = [
    [DIM_LABELS[rowKey] || rowKey, ...colVals, 'Total'],
    ...rowVals.map(r => {
      const vals = colVals.map(c => matrix[r][c] || 0);
      return [r, ...vals, vals.reduce((a, b) => a + b, 0)];
    })
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(matRows), 'CrossTab Matrix');

  // Sheet 3: Filtered Student List
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(studentRowsForSheet(filteredStudents)), 'Filtered Students');

  XLSX.writeFile(wb, `Punjab_ITI_Classified_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

function exportMatrixExcel() {
  if (!window.XLSX || !filteredStudents.length) return alert('No data to export.');
  const wb = XLSX.utils.book_new();
  const { rowKey, colKey, rowVals, colVals, matrix } = buildMatrixData();
  const matRows = [
    [`${DIM_LABELS[rowKey] || rowKey} x ${DIM_LABELS[colKey] || colKey}`],
    [DIM_LABELS[rowKey] || rowKey, ...colVals, 'Total'],
    ...rowVals.map(r => {
      const vals = colVals.map(c => matrix[r][c] || 0);
      return [r, ...vals, vals.reduce((a, b) => a + b, 0)];
    })
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(matRows), 'CrossTab Matrix');
  XLSX.writeFile(wb, `Punjab_ITI_Matrix_${rowKey}_x_${colKey}.xlsx`);
}

function exportFilteredCsv() {
  if (!filteredStudents.length) return alert('No matching records.');
  const rows = studentRowsForSheet(filteredStudents);
  const csv = rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `Punjab_ITI_Students_${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
}

function exportAllWorkbookExcel() {
  if (!window.XLSX || !allStudents.length) return alert('No records to export.');
  const wb = XLSX.utils.book_new();

  const makeDimSheet = (dim, title) => {
    const c = countBy(allStudents, dim);
    return XLSX.utils.aoa_to_sheet([
      [title, 'Students', 'Share %'],
      ...Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v, ((v / allStudents.length) * 100).toFixed(1) + '%'])
    ]);
  };

  XLSX.utils.book_append_sheet(wb, makeDimSheet('district', 'District'), 'By District');
  XLSX.utils.book_append_sheet(wb, makeDimSheet('batch', 'Batch'), 'By Batch');
  XLSX.utils.book_append_sheet(wb, makeDimSheet('tradeName', 'Trade'), 'By Trade');
  XLSX.utils.book_append_sheet(wb, makeDimSheet('category', 'Category'), 'By Category');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(studentRowsForSheet(allStudents)), 'All Students');

  XLSX.writeFile(wb, `Punjab_ITI_Complete_Report_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

// ── ADMIN PANEL & ITI DIRECTORY ─────────────────────────────────
function unlockAdminTabs(switchToAdmin = true) {
  document.getElementById('adminTabContainer')?.classList.remove('d-none');
  document.getElementById('itisTabContainer')?.classList.remove('d-none');
  document.getElementById('settingsTabContainer')?.classList.remove('d-none');
  if (switchToAdmin) {
    switchTab('admin-tab');
  }
}

document.getElementById('loginForm')?.addEventListener('submit', async e => {
  e.preventDefault();
  const id = document.getElementById('adminId').value.trim();
  const pass = document.getElementById('adminPass').value;
  let loggedIn = false;

  if (!_usingLocalFallback && !getApiBase().includes('script.google.com')) {
    try {
      const res = await fetch(`${getApiBase()}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: id, password: pass })
      });
      const json = await res.json();
      if (res.ok && json.status === 'success') {
        adminToken = json.token;
        currentAdminUser = json.username;
        loggedIn = true;
      } else {
        alert(json.message || 'Invalid Admin ID or Password.');
        return;
      }
    } catch {
      // Fallback to static auth below if API unreachable
    }
  }

  if (!loggedIn) {
    let creds = { username: DEFAULT_ADMIN_USER, passHash: DEFAULT_ADMIN_SHA256 };
    try {
      const saved = localStorage.getItem(STATIC_ADMIN_KEY);
      if (saved) creds = JSON.parse(saved);
    } catch {}
    const enteredHash = await sha256Hex(pass);
    if (id === creds.username && enteredHash === creds.passHash) {
      adminToken = 'static-admin-' + Date.now();
      currentAdminUser = id;
      loggedIn = true;
    } else {
      alert('Invalid Admin ID or Password.');
      return;
    }
  }

  sessionStorage.setItem('punjab_iti_admin_token', adminToken);
  sessionStorage.setItem('punjab_iti_admin_user', currentAdminUser);

  const modalEl = document.getElementById('loginModal');
  const modal = bootstrap.Modal.getInstance(modalEl) || new bootstrap.Modal(modalEl);
  modalEl.addEventListener('hidden.bs.modal', async function onHide() {
    modalEl.removeEventListener('hidden.bs.modal', onHide);
    document.getElementById('loginForm').reset();
    unlockAdminTabs(true);
    await fetchStudents(true);
    renderAdminTable();
    applyClassification();
  });
  modal.hide();
});

async function logoutAdmin() {
  adminToken = '';
  currentAdminUser = '';
  sessionStorage.removeItem('punjab_iti_admin_token');
  sessionStorage.removeItem('punjab_iti_admin_user');
  document.getElementById('adminTabContainer')?.classList.add('d-none');
  document.getElementById('itisTabContainer')?.classList.add('d-none');
  document.getElementById('settingsTabContainer')?.classList.add('d-none');
  switchTab('home-tab');
  await fetchStudents(true);
  applyClassification();
}

async function renderAdminTable() {
  await fetchStudents();
  const dist = document.getElementById('adminDistrictFilter')?.value || 'ALL';
  const trade = document.getElementById('adminTradeFilter')?.value || 'ALL';
  const batchFilter = document.getElementById('adminBatchFilter')?.value || 'ALL';
  const dateFilter = document.getElementById('adminDateFilter')?.value || '';
  const rows = allStudents.filter(s =>
    (dist === 'ALL' || s.district === dist) &&
    (trade === 'ALL' || s.tradeName === trade) &&
    (batchFilter === 'ALL' || s.batch === batchFilter) &&
    (!dateFilter || getSubmissionIsoDateKey(s) === dateFilter)
  );

  document.getElementById('adminTableBody').innerHTML = rows.map((s, idx) => {
    const subDate = escapeHtml(getStudentSubmissionDate(s));
    const subDateTime = escapeHtml(getStudentSubmissionDateTime(s));
    return `
    <tr>
      <td style="text-align:center;">${idx + 1}</td>
      <td><span class="id-badge">${escapeHtml(s.id)}</span></td>
      <td title="${subDateTime}" style="white-space:nowrap;">${subDate}</td>
      <td><span class="badge bg-warning-subtle text-dark border border-warning-subtle">${escapeHtml(s.batch || '—')}</span></td>
      <td><strong>${escapeHtml(s.name)}</strong></td>
      <td>${escapeHtml(s.district)}</td>
      <td style="max-width:190px;">${escapeHtml(s.itiName)}</td>
      <td>${escapeHtml(s.tradeCode || s.tradeName)}</td>
      <td><code>${escapeHtml(s.aadhaar || '—')}</code><br><small class="text-muted">${escapeHtml(s.prnNo || 'No PRN')}</small></td>
      <td>${escapeHtml(s.mobile)}</td>
      <td style="text-align:center; white-space:nowrap;">
        <button class="btn-view" onclick="viewStudentModal('${escapeHtml(s.id)}')">👁 View</button>
        <button class="btn-orange" style="padding:5px 9px; font-size:11.5px;" onclick="openEditModal('${escapeHtml(s.id)}')">✏️ Edit</button>
        <button class="btn-pdf" onclick="downloadPDF('${escapeHtml(s.id)}')">📄 PDF</button>
        <button class="btn-del" onclick="handleDeleteStudent('${escapeHtml(s.id)}')">🗑</button>
      </td>
    </tr>`;
  }).join('') || '<tr><td colspan="11" class="text-center py-4 text-muted">No student records found.</td></tr>';
}

function loadAdminSettingsView() {
  const userEl = document.getElementById('newAdminUser');
  if (userEl) userEl.value = currentAdminUser || DEFAULT_ADMIN_USER;
  const cloudEl = document.getElementById('cloudApiUrlInput');
  if (cloudEl) cloudEl.value = localStorage.getItem(CLOUD_API_STORAGE_KEY) || '';
  renderSettingsItiTable();
  populateHighlightItiSelect();
  renderAdminHighlightsGrid();
}

function setItiSettingsMsg(text, isError = false) {
  const el = document.getElementById('itiSettingsMsg');
  if (!el) return;
  el.className = `small fw-semibold mb-2 ${isError ? 'text-danger' : 'text-success'}`;
  el.textContent = text;
}

function renderSettingsItiTable() {
  const tbody = document.getElementById('settingsItiTableBody');
  if (!tbody) return;
  const list = getActiveItiList();
  tbody.innerHTML = list.map((i, idx) => `
    <tr>
      <td>${idx + 1}</td>
      <td><span class="badge bg-primary-subtle text-primary border border-primary-subtle">${escapeHtml(i.district)}</span></td>
      <td><strong>${escapeHtml(i.itiName)}</strong></td>
      <td>${escapeHtml(i.itiType || 'Govt. ITI')}</td>
      <td style="text-align:center;">
        <button type="button" class="btn-del" onclick="handleRemoveItiCollege(${idx}, ${i.id ? Number(i.id) : 'null'})">🗑</button>
      </td>
    </tr>`).join('') || '<tr><td colspan="5" class="text-center py-3 text-muted">No ITI colleges listed. Add or upload above.</td></tr>';
}

async function persistItiCollegeChanges(newList, apiPayload) {
  const base = getApiBase();
  if (isCloudGas(base) && apiPayload) {
    try {
      const res = await fetch(base, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'saveItis', ...apiPayload })
      });
      const json = await res.json();
      if (json && json.status === 'success' && Array.isArray(json.itis)) {
        window.ITI_MASTER_DATA = json.itis;
      } else {
        window.ITI_MASTER_DATA = newList;
      }
    } catch (e) {
      window.ITI_MASTER_DATA = newList;
    }
  } else if (isLocalServer() && apiPayload) {
    const res = await fetch(`${base}/api/itis`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(apiPayload)
    });
    const json = await res.json();
    if (!res.ok || json.status !== 'success') throw new Error(json.message || 'Failed to save ITI colleges');
    window.ITI_MASTER_DATA = json.itis;
  } else {
    window.ITI_MASTER_DATA = newList;
  }
  localStorage.setItem(ITI_COLLEGES_STORAGE_KEY, JSON.stringify(window.ITI_MASTER_DATA));
  refreshFormDistrictAndItiOptions();
  renderSettingsItiTable();
  if (typeof renderItiDirectory === 'function') renderItiDirectory();
}

function mergeItiLists(existing, incoming, replace = false) {
  const baseList = replace ? [] : [...existing];
  const seen = new Set(baseList.map(x => `${String(x.district).toUpperCase()}||${String(x.itiName).toLowerCase()}`));
  let added = 0;
  incoming.forEach(item => {
    const district = String(item.district || '').trim().toUpperCase();
    const itiName = String(item.itiName || '').trim();
    const itiType = String(item.itiType || 'Govt. ITI').trim() || 'Govt. ITI';
    if (!district || !itiName) return;
    const key = `${district}||${itiName.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    baseList.push({ district, itiName, itiType });
    added++;
  });
  return { merged: baseList, added };
}

async function handleAddSingleIti() {
  const district = (document.getElementById('addItiDistrict')?.value || '').trim().toUpperCase();
  const itiName = (document.getElementById('addItiName')?.value || '').trim();
  const itiType = (document.getElementById('addItiType')?.value || 'Govt. ITI').trim();
  if (!district) return setItiSettingsMsg('❌ Please select a district first.', true);
  if (itiName.length < 3) return setItiSettingsMsg('❌ Please enter a valid ITI college name.', true);

  try {
    const { merged, added } = mergeItiLists(getActiveItiList(), [{ district, itiName, itiType }], false);
    if (!added) return setItiSettingsMsg('⚠️ This ITI college is already in the list.', true);
    await persistItiCollegeChanges(merged, { colleges: [{ district, itiName, itiType }] });
    document.getElementById('addItiName').value = '';
    setItiSettingsMsg(`✅ Added "${itiName}" (${district}). Students can now select it!`);
  } catch (err) {
    setItiSettingsMsg('❌ ' + err.message, true);
  }
}

async function handleUploadItiFile() {
  const file = document.getElementById('itiUploadFile')?.files[0];
  const replace = !!document.getElementById('itiUploadReplace')?.checked;
  if (!file) return setItiSettingsMsg('❌ Please choose an Excel (.xlsx), CSV, or JSON file first.', true);

  try {
    let rows = [];
    const fname = file.name.toLowerCase();
    if (fname.endsWith('.json')) {
      const parsed = JSON.parse(await file.text());
      rows = Array.isArray(parsed) ? parsed : [];
    } else if (fname.endsWith('.txt') || fname.endsWith('.csv')) {
      const text = await file.text();
      if (window.XLSX && fname.endsWith('.csv')) {
        const wb = XLSX.read(text, { type: 'string' });
        rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
      } else {
        rows = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(line => {
          const parts = line.split(/[,\t|]/).map(s => s.trim());
          return parts.length >= 2
            ? { district: parts[0], itiName: parts[1], itiType: parts[2] || 'Govt. ITI' }
            : { district: document.getElementById('pasteItiDistrict')?.value || 'RUPNAGAR', itiName: parts[0], itiType: 'Govt. ITI' };
        });
      }
    } else if (window.XLSX) {
      const wb = XLSX.read(await file.arrayBuffer());
      rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
    } else {
      throw new Error('Spreadsheet library is still loading. Try CSV or paste.');
    }

    const normalized = rows.map(r => {
      const district = r.district || r.District || r['District Name'] || r.DISTRICT || document.getElementById('pasteItiDistrict')?.value || '';
      const itiName = r.itiName || r['ITI Name'] || r['College Name'] || r.College || r.Name || r.college || r.name || '';
      const itiType = r.itiType || r['ITI Type'] || r.Type || r.type || 'Govt. ITI';
      return { district, itiName, itiType };
    }).filter(x => x.district && x.itiName);

    if (!normalized.length) throw new Error('No valid colleges found. Include District and ITI Name columns.');
    const { merged, added } = mergeItiLists(getActiveItiList(), normalized, replace);
    await persistItiCollegeChanges(merged, { colleges: normalized, replace });
    document.getElementById('itiUploadFile').value = '';
    setItiSettingsMsg(`✅ Uploaded ${added} ITI college(s). Total active colleges: ${getActiveItiList().length}.`);
  } catch (err) {
    setItiSettingsMsg('❌ ' + err.message, true);
  }
}

async function handlePasteItiNames() {
  const defaultDist = (document.getElementById('pasteItiDistrict')?.value || '').trim().toUpperCase();
  const raw = (document.getElementById('itiPasteText')?.value || '').trim();
  if (!raw) return setItiSettingsMsg('❌ Please paste one or more ITI college names.', true);

  const items = [];
  raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean).forEach(line => {
    const parts = line.split(/[,\t|]/).map(s => s.trim()).filter(Boolean);
    if (parts.length >= 2 && (window.PUNJAB_DISTRICTS || []).includes(parts[0].toUpperCase())) {
      items.push({ district: parts[0].toUpperCase(), itiName: parts[1], itiType: parts[2] || 'Govt. ITI' });
    } else if (defaultDist) {
      items.push({ district: defaultDist, itiName: parts[0], itiType: parts[1] || 'Govt. ITI' });
    }
  });

  if (!items.length) return setItiSettingsMsg('❌ Select Default District or use "District, ITI Name" format.', true);
  try {
    const { merged, added } = mergeItiLists(getActiveItiList(), items, false);
    if (!added) return setItiSettingsMsg('⚠️ All pasted colleges are already in the list.', true);
    await persistItiCollegeChanges(merged, { colleges: items });
    document.getElementById('itiPasteText').value = '';
    setItiSettingsMsg(`✅ Added ${added} pasted ITI college(s).`);
  } catch (err) {
    setItiSettingsMsg('❌ ' + err.message, true);
  }
}

async function handleRemoveItiCollege(idx, dbId) {
  const list = getActiveItiList();
  const target = list[idx];
  if (!target || !confirm(`Remove "${target.itiName}" from college dropdown?`)) return;
  try {
    const removed = getRemovedDefaultItiKeys();
    removed.add(itiRecordKey(target));
    localStorage.setItem(REMOVED_DEFAULT_ITIS_KEY, JSON.stringify([...removed]));
    const base = getApiBase();
    if (isCloudGas(base)) {
      const updated = list.filter((_, i) => i !== idx);
      try {
        const res = await fetch(base, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: 'deleteIti', id: dbId || target.id, district: target.district, itiName: target.itiName })
        });
        const json = await res.json();
        window.ITI_MASTER_DATA = (json && json.status === 'success' && Array.isArray(json.itis)) ? json.itis : updated;
      } catch (e) {
        window.ITI_MASTER_DATA = updated;
      }
      localStorage.setItem(ITI_COLLEGES_STORAGE_KEY, JSON.stringify(window.ITI_MASTER_DATA));
    } else if (isLocalServer() && dbId) {
      const res = await fetch(`${base}/api/itis/${dbId}`, { method: 'DELETE', headers: authHeaders() });
      if (!res.ok) throw new Error('Failed to remove college');
      await loadItiColleges();
    } else {
      const updated = list.filter((_, i) => i !== idx);
      window.ITI_MASTER_DATA = updated;
      localStorage.setItem(ITI_COLLEGES_STORAGE_KEY, JSON.stringify(updated));
    }
    refreshFormDistrictAndItiOptions();
    renderSettingsItiTable();
    if (typeof renderItiDirectory === 'function') renderItiDirectory();
    setItiSettingsMsg(`✅ Removed "${target.itiName}".`);
  } catch (err) {
    setItiSettingsMsg('❌ ' + err.message, true);
  }
}

async function resetDefaultItiColleges() {
  const defaults = (window.DEFAULT_PUNJAB_ITIS || []).map(x => ({ ...x }));
  if (!confirm(`Restore the default ${defaults.length} Punjab ITI colleges list?`)) return;
  try {
    localStorage.removeItem(REMOVED_DEFAULT_ITIS_KEY);
    await persistItiCollegeChanges(defaults, { reset: true });
    setItiSettingsMsg(`✅ Restored default ${defaults.length} ITI colleges.`);
  } catch (err) {
    setItiSettingsMsg('❌ ' + err.message, true);
  }
}

function downloadSampleItiCsv() {
  const csv = [
    'District,ITI Name,ITI Type',
    'RUPNAGAR,Govt. ITI (W) Morinda,Govt. ITI (Women)',
    'RUPNAGAR,Govt. ITI Rupnagar,Govt. ITI',
    'S.A.S NAGAR,Govt. ITI (W) Kharar,Govt. ITI (Women)',
    'SBS NAGAR,Govt. ITI (W) SBS Nagar,Govt. ITI (Women)'
  ].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'Sample_Punjab_ITI_Colleges.csv';
  a.click();
}

// ── PORTAL HIGHLIGHTS & PHOTO GALLERY ───────────────────────────
function populateHighlightItiSelect() {
  ['highlightItiName', 'editHighlightItiName'].forEach(id => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const prev = sel.value;
    sel.innerHTML = '<option value="">— General / All ITIs —</option>';
    getActiveItiList().forEach(i => {
      sel.insertAdjacentHTML('beforeend', `<option value="${escapeHtml(i.itiName)}" data-district="${escapeHtml(i.district)}">${escapeHtml(i.itiName)} (${escapeHtml(i.district)})</option>`);
    });
    if (prev) sel.value = prev;
  });
}

async function loadHighlights() {
  const base = getApiBase();
  if (isCloudGas(base)) {
    try {
      const res = await fetch(`${base}?action=listHighlights`, { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        if (json && json.status === 'success' && Array.isArray(json.highlights)) {
          allHighlights = json.highlights;
          try { localStorage.setItem(HIGHLIGHTS_STORAGE_KEY, JSON.stringify(json.highlights)); } catch (e) {}
          renderHomeHighlights(currentHighlightFilter);
          renderAdminHighlightsGrid();
          return allHighlights;
        }
      }
    } catch (e) { /* fall back to static/localStorage */ }
  } else if (isLocalServer()) {
    try {
      const res = await fetch(`${base}/api/highlights`, { cache: 'no-store' });
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows)) {
          allHighlights = rows;
          try { localStorage.setItem(HIGHLIGHTS_STORAGE_KEY, JSON.stringify(rows)); } catch (e) {}
          renderHomeHighlights(currentHighlightFilter);
          renderAdminHighlightsGrid();
          return allHighlights;
        }
      }
    } catch (e) { /* fall back to localStorage */ }
  }
  try {
    const saved = JSON.parse(localStorage.getItem(HIGHLIGHTS_STORAGE_KEY) || '[]');
    if (Array.isArray(saved) && saved.length) {
      allHighlights = saved;
    } else {
      const staticRes = await fetch('data/highlights.json', { cache: 'no-store' }).catch(() => null);
      if (staticRes && staticRes.ok) {
        const rows = await staticRes.json();
        allHighlights = Array.isArray(rows) ? rows : [];
      } else {
        allHighlights = [];
      }
    }
  } catch (e) {
    allHighlights = [];
  }
  renderHomeHighlights(currentHighlightFilter);
  renderAdminHighlightsGrid();
  return allHighlights;
}

function filterHighlights(category, btnEl) {
  currentHighlightFilter = category || 'ALL';
  if (btnEl) {
    document.querySelectorAll('#highlightFilterBar .highlight-pill').forEach(b => b.classList.remove('active'));
    btnEl.classList.add('active');
  }
  renderHomeHighlights(currentHighlightFilter);
}

function renderHeroPhotoFlow() {
  const flowEl = document.getElementById('heroPhotoFlow');
  if (!flowEl) return;

  const photos = (allHighlights || []).filter(h => h && h.imageBase64);
  let baseTiles = [];
  if (photos.length) {
    // Repeat cleanly until at least 8 tiles so marquee tracks stay full edge-to-edge
    while (baseTiles.length < 8) {
      photos.forEach(p => { if (baseTiles.length < 12) baseTiles.push(p); });
    }
  } else {
    const placeholders = [
      { img: 'assets/dte-logo.jpeg', label: 'Deptt. of Tech. Edu. & Indl. Trg.' },
      { label: '👥 Batch Group Photos', icon: '📸' },
      { img: 'assets/nielit-logo.jpeg', label: 'NIELIT Collaboration' },
      { label: '🏫 Classroom Sessions', icon: '🎓' },
      { label: '💻 Practical Lab Moments', icon: '🖥️' },
      { label: '🏆 Campus Events & Awards', icon: '✨' }
    ];
    baseTiles = [...placeholders, ...placeholders];
  }

  const renderTile = item => item.imageBase64
    ? `<div class="hero-flow-tile"><img src="${escapeHtml(item.imageBase64)}" alt="${escapeHtml(item.title || 'Highlight')}"><span class="hero-flow-label">${escapeHtml(item.title || item.category || 'ITI Highlight')}</span></div>`
    : `<div class="hero-flow-tile"><div class="hero-flow-tile-fallback">${item.img ? `<img src="${escapeHtml(item.img)}" alt="${escapeHtml(item.label)}">` : `<div style="font-size:28px;">${item.icon}</div>`}<span>${escapeHtml(item.label)}</span></div></div>`;

  const row1Html = [...baseTiles, ...baseTiles].map(renderTile).join('');
  const row2Source = [...baseTiles].reverse();
  const row2Html = [...row2Source, ...row2Source].map(renderTile).join('');

  flowEl.innerHTML = `
    <div class="hero-flow-row"><div class="hero-flow-track">${row1Html}</div></div>
    <div class="hero-flow-row"><div class="hero-flow-track hero-flow-track--reverse">${row2Html}</div></div>`;
}

function renderHomeHighlights(category = 'ALL') {
  renderHeroPhotoFlow();
  const grid = document.getElementById('highlightsGrid');
  if (!grid) return;
  const rows = category === 'ALL' ? allHighlights : allHighlights.filter(h => h.category === category);
  if (!rows.length) {
    grid.innerHTML = `
      <div class="highlight-empty">
        <div style="font-size:34px; margin-bottom:8px;">📸</div>
        <div class="fw-bold text-dark mb-1">${category === 'ALL' ? 'No Portal Highlights Uploaded Yet' : `No "${escapeHtml(category)}" Photos Yet`}</div>
        <div class="small">Admins can upload Group Photos, Classroom Photos, Labs, and Event Highlights inside <strong>Admin Settings</strong>.</div>
      </div>`;
    return;
  }

  grid.innerHTML = rows.map(h => `
    <div class="highlight-card" onclick="openHighlightLightbox('${escapeHtml(h.id)}')">
      <div class="highlight-img-wrap">
        <img src="${escapeHtml(h.imageBase64)}" alt="${escapeHtml(h.title)}" loading="lazy">
        <span class="highlight-cat-badge">${escapeHtml(h.category || 'Highlight')}</span>
      </div>
      <div class="highlight-card-body">
        <div class="highlight-card-title">${escapeHtml(h.title)}</div>
        ${(h.itiName || h.district) ? `<div class="highlight-card-meta">🏛️ ${escapeHtml(h.itiName || h.district)}${h.itiName && h.district ? ` · ${escapeHtml(h.district)}` : ''}</div>` : ''}
        ${h.caption ? `<p class="highlight-card-caption">${escapeHtml(h.caption)}</p>` : ''}
      </div>
    </div>`).join('');
}

function openHighlightLightbox(id) {
  const h = allHighlights.find(x => String(x.id) === String(id));
  if (!h) return;
  document.getElementById('lightboxCategory').textContent = h.category || 'Highlight';
  document.getElementById('lightboxTitle').textContent = h.title || 'Campus Highlight';
  document.getElementById('lightboxImage').src = h.imageBase64;
  const locText = h.itiName ? `🏛️ ${h.itiName}${h.district ? ` (${h.district})` : ''}` : (h.district || 'Punjab ITI Portal');
  const itiEl = document.getElementById('lightboxIti');
  if (itiEl) {
    itiEl.innerHTML = escapeHtml(locText) + (h.driveUrl ? ` &nbsp;·&nbsp; <a href="${escapeHtml(h.driveUrl)}" target="_blank" rel="noopener noreferrer">↗ Open Full Photo in Drive</a>` : '');
  }
  document.getElementById('lightboxCaption').textContent = h.caption || '';
  new bootstrap.Modal(document.getElementById('highlightLightboxModal')).show();
}

function setHighlightSettingsMsg(text, isError = false) {
  const el = document.getElementById('highlightSettingsMsg');
  if (!el) return;
  el.className = `small fw-semibold mb-2 ${isError ? 'text-danger' : 'text-success'}`;
  el.textContent = text;
}

function compressHighlightFile(file, maxDim = 960, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read ' + file.name));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image: ' + file.name));
      img.onload = () => resolve(compressImageSourceToDataUrl(img, maxDim, quality) || reader.result);
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function handleUploadHighlights() {
  const cat = document.getElementById('highlightCategory')?.value || 'Group Photo';
  const itiSel = document.getElementById('highlightItiName');
  const itiName = itiSel?.value || '';
  const district = itiSel?.selectedOptions[0]?.dataset?.district || '';
  const baseTitle = (document.getElementById('highlightTitle')?.value || '').trim();
  const caption = (document.getElementById('highlightCaption')?.value || '').trim();
  const files = Array.from(document.getElementById('highlightPhotoInput')?.files || []);

  if (!files.length) return setHighlightSettingsMsg('❌ Please choose one or more photos first.', true);
  const btn = document.getElementById('uploadHighlightBtn');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Optimizing & Publishing...'; }

  try {
    const items = [];
    for (let idx = 0; idx < files.length; idx++) {
      const file = files[idx];
      if (!file.type.startsWith('image/')) continue;
      const imageBase64 = await compressHighlightFile(file);
      const title = baseTitle
        ? (files.length > 1 ? `${baseTitle} (${idx + 1})` : baseTitle)
        : (file.name.replace(/\.[^.]+$/, '') || cat);
      items.push({ title, category: cat, itiName, district, caption, imageBase64 });
    }
    if (!items.length) throw new Error('No valid image files selected.');

    const base = getApiBase();
    const isGas = isCloudGas(base);
    let syncedToCloud = true;
    let driveFallbackNote = false;
    if (isGas) {
      for (const it of items) {
        it.imageBase64 = await fitDataUrlUnderLimit(it.imageBase64, 450000);
        let json;
        try {
          json = await gasPostJson(base, { action: 'createHighlight', ...it });
        } catch (netErr) {
          json = { status: 'error', driveAuthRequired: true, message: netErr.message };
        }
        if (json.status !== 'success') {
          // Try compact cell-sized fallback if Google Drive permission is pending
          const compactImg = await fitDataUrlUnderLimit(it.imageBase64, 38000);
          try {
            json = await gasPostJson(base, { action: 'createHighlight', ...it, imageBase64: compactImg });
            if (json && json.status === 'success') driveFallbackNote = true;
          } catch (e2) {}
        }
        if (json && json.status === 'success' && Array.isArray(json.highlights)) {
          allHighlights = json.highlights;
        } else {
          syncedToCloud = false;
          const now = new Date().toISOString();
          allHighlights = [{
            id: 'HL-' + Math.random().toString(36).slice(2, 10).toUpperCase(),
            ...it,
            createdAt: now
          }, ...allHighlights];
        }
      }
    } else if (isLocalServer()) {
      const res = await fetch(`${base}/api/highlights`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ items })
      });
      const json = await res.json();
      if (!res.ok || json.status !== 'success') throw new Error(json.message || 'Upload failed');
      allHighlights = json.highlights;
    } else {
      const now = new Date().toISOString();
      const created = items.map(it => ({
        id: 'HL-' + Math.random().toString(36).slice(2, 10).toUpperCase(),
        ...it,
        createdAt: now
      }));
      allHighlights = [...created, ...allHighlights];
    }
    try { localStorage.setItem(HIGHLIGHTS_STORAGE_KEY, JSON.stringify(allHighlights)); } catch (e) {}

    document.getElementById('highlightPhotoInput').value = '';
    document.getElementById('highlightTitle').value = '';
    document.getElementById('highlightCaption').value = '';
    renderHomeHighlights(currentHighlightFilter);
    renderAdminHighlightsGrid();
    if (isGas && !syncedToCloud) {
      setHighlightSettingsMsg(`⚠️ Google Drive is not authorized yet in Apps Script (saved ${items.length} photo(s) in this browser). Click "📋 Copy Updated Apps Script" -> paste in Apps Script -> click "Run" on authorizeDrive -> Allow -> Deploy New Version.`, true);
    } else if (isGas && driveFallbackNote) {
      setHighlightSettingsMsg(`✅ Published ${items.length} photo(s) publicly via Google Sheet! (Tip: Run "authorizeDrive" once in Apps Script & Deploy New Version to save full-res files in Google Drive.)`);
    } else {
      setHighlightSettingsMsg(`✅ Published ${items.length} photo(s) to Portal Highlights!`);
    }
  } catch (err) {
    setHighlightSettingsMsg('❌ ' + err.message, true);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '📸 Publish to Highlights'; }
  }
}

function renderAdminHighlightsGrid() {
  const grid = document.getElementById('adminHighlightsGrid');
  if (!grid) return;
  if (!allHighlights.length) {
    grid.innerHTML = '<div class="col-12 small text-muted text-center py-3 bg-white border rounded-3">No highlights published yet. Upload Group Photos, Classroom Photos, or Campus Photos above.</div>';
    return;
  }
  grid.innerHTML = allHighlights.map(h => `
    <div class="col-sm-6 col-md-4 col-lg-3">
      <div class="card h-100 shadow-sm border">
        <img src="${escapeHtml(h.imageBase64)}" class="card-img-top" alt="${escapeHtml(h.title)}" style="height:135px; object-fit:cover; cursor:pointer;" onclick="openHighlightLightbox('${escapeHtml(h.id)}')">
        <div class="card-body p-2 d-flex flex-column">
          <div class="d-flex justify-content-between align-items-center mb-1 gap-1">
            <span class="badge bg-primary-subtle text-primary">${escapeHtml(h.category || 'Photo')}</span>
            <div class="d-flex gap-1">
              <button type="button" class="btn-view" style="padding:2px 7px;" onclick="openEditHighlightModal('${escapeHtml(h.id)}')" title="Edit photo & details">✏️</button>
              <button type="button" class="btn-del" style="padding:2px 7px;" onclick="handleDeleteHighlight('${escapeHtml(h.id)}')" title="Delete">🗑</button>
            </div>
          </div>
          <div class="fw-bold small text-dark text-truncate" title="${escapeHtml(h.title)}">${escapeHtml(h.title)}</div>
          ${h.itiName ? `<div class="text-muted text-truncate" style="font-size:11px;">${escapeHtml(h.itiName)}</div>` : ''}
        </div>
      </div>
    </div>`).join('');
}

async function handleDeleteHighlight(id) {
  if (!confirm('Remove this photo from Portal Highlights?')) return;
  try {
    const base = getApiBase();
    if (isCloudGas(base)) {
      const res = await fetch(base, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'deleteHighlight', id })
      });
      const json = await res.json();
      if (json && json.status === 'success' && Array.isArray(json.highlights)) {
        allHighlights = json.highlights;
      } else {
        allHighlights = allHighlights.filter(h => String(h.id) !== String(id));
      }
    } else if (isLocalServer()) {
      const res = await fetch(`${base}/api/highlights/${encodeURIComponent(id)}`, { method: 'DELETE', headers: authHeaders() });
      if (!res.ok) throw new Error('Delete failed');
      allHighlights = allHighlights.filter(h => String(h.id) !== String(id));
    } else {
      allHighlights = allHighlights.filter(h => String(h.id) !== String(id));
    }
    try { localStorage.setItem(HIGHLIGHTS_STORAGE_KEY, JSON.stringify(allHighlights)); } catch (e) {}
    renderHomeHighlights(currentHighlightFilter);
    renderAdminHighlightsGrid();
    setHighlightSettingsMsg('✅ Highlight photo removed.');
  } catch (err) {
    setHighlightSettingsMsg('❌ ' + err.message, true);
  }
}

function exportHighlightsJson() {
  const blob = new Blob([JSON.stringify(allHighlights, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `Punjab_ITI_Highlights_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
}

async function importHighlightsJson(evt) {
  const file = evt.target?.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (!Array.isArray(parsed) || !parsed.length) throw new Error('Invalid or empty JSON file.');
    const valid = parsed.filter(x => x && x.imageBase64);
    if (!valid.length) throw new Error('No highlight photos found in JSON.');
    const base = getApiBase();
    const isGas = isCloudGas(base);
    let syncedToCloud = true;
    if (isGas) {
      for (const it of valid) {
        it.imageBase64 = await fitDataUrlUnderLimit(it.imageBase64, 1400000);
      }
      const res = await fetch(base, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'createHighlights', items: valid })
      });
      const json = await res.json();
      if (json && json.status === 'success' && Array.isArray(json.highlights)) {
        allHighlights = json.highlights;
      } else {
        syncedToCloud = false;
        allHighlights = [...valid, ...allHighlights];
      }
    } else if (isLocalServer()) {
      const res = await fetch(`${base}/api/highlights`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ items: valid })
      });
      const json = await res.json();
      if (!res.ok || json.status !== 'success') throw new Error(json.message || 'Import failed');
      allHighlights = json.highlights;
    } else {
      allHighlights = [...valid, ...allHighlights];
    }
    try { localStorage.setItem(HIGHLIGHTS_STORAGE_KEY, JSON.stringify(allHighlights)); } catch (e) {}
    renderHomeHighlights(currentHighlightFilter);
    renderAdminHighlightsGrid();
    if (isGas && !syncedToCloud) {
      setHighlightSettingsMsg(`⚠️ Imported ${valid.length} photo(s) in this browser! Click "📋 Copy Updated Apps Script" & deploy a New Version in Google Apps Script to share publicly.`, true);
    } else {
      setHighlightSettingsMsg(`✅ Imported ${valid.length} highlight photo(s)!`);
    }
  } catch (err) {
    setHighlightSettingsMsg('❌ ' + err.message, true);
  } finally {
    evt.target.value = '';
  }
}

let editHighlightDraftPhoto = '';

function openEditHighlightModal(id) {
  const h = allHighlights.find(x => String(x.id) === String(id));
  if (!h) return;
  populateHighlightItiSelect();
  document.getElementById('editHighlightId').value = h.id;
  document.getElementById('editHighlightCategory').value = h.category || 'Group Photo';
  document.getElementById('editHighlightItiName').value = h.itiName || '';
  document.getElementById('editHighlightTitle').value = h.title || '';
  document.getElementById('editHighlightCaption').value = h.caption || '';
  editHighlightDraftPhoto = h.imageBase64 || '';
  document.getElementById('editHighlightPreview').src = editHighlightDraftPhoto;
  const fIn = document.getElementById('editHighlightPhotoFile');
  if (fIn) fIn.value = '';
  new bootstrap.Modal(document.getElementById('editHighlightModal')).show();
}

function openHighlightImageEditor() {
  if (!editHighlightDraftPhoto) return;
  openPhotoEditor(editHighlightDraftPhoto, { maxDim: 960, aspect: 'orig' }, editedUrl => {
    editHighlightDraftPhoto = editedUrl;
    document.getElementById('editHighlightPreview').src = editedUrl;
  });
}

async function saveHighlightEdits() {
  const id = document.getElementById('editHighlightId')?.value;
  if (!id) return;
  const category = document.getElementById('editHighlightCategory')?.value || 'Group Photo';
  const itiSel = document.getElementById('editHighlightItiName');
  const itiName = itiSel?.value || '';
  const district = itiSel?.selectedOptions[0]?.dataset?.district || '';
  const title = (document.getElementById('editHighlightTitle')?.value || '').trim() || 'Campus Highlight';
  const caption = (document.getElementById('editHighlightCaption')?.value || '').trim();
  const payload = { category, itiName, district, title, caption, imageBase64: editHighlightDraftPhoto };

  try {
    const base = getApiBase();
    const isGas = isCloudGas(base);
    let syncedToCloud = true;
    if (isGas) {
      if (String(payload.imageBase64 || '').startsWith('data:image/')) {
        payload.imageBase64 = await fitDataUrlUnderLimit(payload.imageBase64, 450000);
      }
      let json;
      try {
        json = await gasPostJson(base, { action: 'updateHighlight', id, ...payload });
      } catch (netErr) {
        json = { status: 'error', driveAuthRequired: true, message: netErr.message };
      }
      if (json.status !== 'success' && String(payload.imageBase64 || '').startsWith('data:image/')) {
        payload.imageBase64 = await fitDataUrlUnderLimit(payload.imageBase64, 38000);
        try { json = await gasPostJson(base, { action: 'updateHighlight', id, ...payload }); } catch (e2) {}
      }
      if (json && json.status === 'success' && Array.isArray(json.highlights)) {
        allHighlights = json.highlights;
      } else {
        syncedToCloud = false;
        allHighlights = allHighlights.map(h => String(h.id) === String(id) ? { ...h, ...payload } : h);
      }
    } else if (isLocalServer()) {
      const res = await fetch(`${base}/api/highlights/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload)
      });
      const json = await res.json();
      if (!res.ok || json.status !== 'success') throw new Error(json.message || 'Update failed');
      allHighlights = allHighlights.map(h => String(h.id) === String(id) ? json.highlight : h);
    } else {
      allHighlights = allHighlights.map(h => String(h.id) === String(id) ? { ...h, ...payload } : h);
    }
    try { localStorage.setItem(HIGHLIGHTS_STORAGE_KEY, JSON.stringify(allHighlights)); } catch (e) {}
    bootstrap.Modal.getInstance(document.getElementById('editHighlightModal'))?.hide();
    renderHomeHighlights(currentHighlightFilter);
    renderAdminHighlightsGrid();
    if (isGas && !syncedToCloud) {
      setHighlightSettingsMsg(`⚠️ Google Drive needs authorization in Apps Script (updated "${title}" locally). Click "📋 Copy Updated Apps Script" -> paste -> Run "authorizeDrive" -> Deploy New Version.`, true);
    } else {
      setHighlightSettingsMsg(`✅ Updated highlight "${title}"!`);
    }
  } catch (err) {
    alert('Failed to save photo edits: ' + err.message);
  }
}

async function copyUpdatedAppsScript() {
  try {
    const res = await fetch('google_apps_script.gs', { cache: 'no-store' });
    if (!res.ok) throw new Error('Could not load google_apps_script.gs');
    const code = await res.text();
    await navigator.clipboard.writeText(code);
    alert('✅ Copied the updated Google Apps Script code!\n\nIMPORTANT — Do these 4 steps in your Google Sheet:\n1. Extensions -> Apps Script\n2. Select All -> Paste -> Save\n3. Click ▶ Run on "authorizeDrive" at the top -> Review Permissions -> Allow Google Drive!\n4. Deploy -> Manage deployments -> Edit (pencil) -> Version: New version -> Deploy');
  } catch (err) {
    window.open('google_apps_script.gs', '_blank');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('editHighlightPhotoFile')?.addEventListener('change', async e => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    editHighlightDraftPhoto = await compressHighlightFile(file);
    document.getElementById('editHighlightPreview').src = editHighlightDraftPhoto;
  });
});

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('adminCredsForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const newUsername = document.getElementById('newAdminUser').value.trim();
    const newPassword = document.getElementById('newAdminPass').value;
    const confirmPass = document.getElementById('confirmAdminPass').value;
    const msg = document.getElementById('adminCredsMsg');

    if (newPassword !== confirmPass) {
      msg.className = 'small fw-semibold mt-2 text-danger';
      msg.textContent = '❌ Passwords do not match.';
      return;
    }

    try {
      if (!_usingLocalFallback && !getApiBase().includes('script.google.com')) {
        const res = await fetch(`${getApiBase()}/api/admin/update`, {
          method: 'POST',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ newUsername, newPassword })
        });
        const json = await res.json();
        if (!res.ok || json.status !== 'success') throw new Error(json.message || 'Failed to update credentials');
      }
      const passHash = await sha256Hex(newPassword);
      localStorage.setItem(STATIC_ADMIN_KEY, JSON.stringify({ username: newUsername, passHash }));
      currentAdminUser = newUsername;
      sessionStorage.setItem('punjab_iti_admin_user', newUsername);
      document.getElementById('newAdminPass').value = '';
      document.getElementById('confirmAdminPass').value = '';
      msg.className = 'small fw-semibold mt-2 text-success';
      msg.textContent = `✅ Admin credentials updated! Login ID is now "${newUsername}".`;
    } catch (err) {
      msg.className = 'small fw-semibold mt-2 text-danger';
      msg.textContent = '❌ ' + err.message;
    }
  });
});

function saveCloudApiUrl() {
  const val = (document.getElementById('cloudApiUrlInput')?.value || '').trim();
  if (!val) return alert('Please enter a valid URL.');
  localStorage.setItem(CLOUD_API_STORAGE_KEY, val);
  alert('Cloud API URL saved! Refreshing records...');
  fetchStudents(true).then(() => { renderDashboard(allStudents); renderAdminTable(); });
}

function clearCloudApiUrl() {
  localStorage.removeItem(CLOUD_API_STORAGE_KEY);
  document.getElementById('cloudApiUrlInput').value = '';
  alert('Cloud API URL cleared.');
}

function exportAllJsonBackup() {
  const blob = new Blob([JSON.stringify(allStudents, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `Punjab_ITI_Backup_${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
}

async function seed25ToCloud() {
  const seeds = getDefaultSeedStudents();
  if (!confirm(`Add ${seeds.length} initial ITI slots (Rupnagar 16, S.A.S Nagar 6, SBS Nagar 3) to your database?`)) return;
  let added = 0;
  for (const s of seeds) {
    await createStudentRecord(s);
    added++;
  }
  await fetchStudents(true);
  renderAdminTable();
  renderDashboard(allStudents);
  applyClassification();
  alert(`✅ Added ${added} ITI student slots!`);
}

async function adminClearAllRecords() {
  if (!confirm('Are you sure you want to delete ALL student records? This cannot be undone.')) return;
  if (!_usingLocalFallback && !getApiBase().includes('script.google.com')) {
    const res = await fetch(`${getApiBase()}/api/students/clear`, { method: 'POST', headers: authHeaders() });
    if (!res.ok) return alert('Failed to clear records.');
  }
  allStudents = [];
  if (_usingLocalFallback) localStorage.setItem(LOCAL_STORAGE_KEY, '[]');
  renderAdminTable();
  renderDashboard(allStudents);
  applyClassification();
}

async function handleDeleteStudent(id) {
  if (!confirm(`Delete student record ${id}?`)) return;
  await deleteStudentRecord(id);
  renderAdminTable();
  loadDashboard(false);
}

async function handleBulkImport() {
  const file = document.getElementById('bulkImportFile')?.files[0];
  const msg = document.getElementById('importStatusMsg');
  if (!file) { msg.textContent = 'Please select a file first.'; return; }

  try {
    let records = [];
    if (file.name.toLowerCase().endsWith('.json')) {
      records = JSON.parse(await file.text());
    } else if (window.XLSX) {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const ws = wb.Sheets[wb.SheetNames[0]];
      records = XLSX.utils.sheet_to_json(ws);
    } else {
      throw new Error('Spreadsheet parser not loaded.');
    }

    if (!Array.isArray(records) || !records.length) throw new Error('No rows found in file.');

    const base = getApiBase();
    if (!_usingLocalFallback && !base.includes('script.google.com')) {
      const res = await fetch(`${base}/api/students/import`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ records })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || 'Import failed');
      msg.textContent = `✅ Imported ${json.inserted} student records!`;
    } else {
      let okCount = 0;
      for (const r of records) {
        if (r.name && r.district) {
          await createStudentRecord(r);
          okCount++;
        }
      }
      msg.textContent = `✅ Imported ${okCount} student records!`;
    }

    await fetchStudents(true);
    renderAdminTable();
    loadDashboard(false);
  } catch (err) {
    msg.textContent = '❌ ' + err.message;
  }
}

// ── ITI DIRECTORY STATUS ────────────────────────────────────────
let _itiRowsCache = [];

async function renderItiDirectory() {
  await fetchStudents();
  const byIti = {};
  allStudents.forEach(s => {
    const key = (s.itiName || '').trim().toLowerCase();
    if (!byIti[key]) byIti[key] = { count: 0, trades: new Set() };
    byIti[key].count++;
    if (s.tradeCode || s.tradeName) byIti[key].trades.add(s.tradeCode || s.tradeName);
  });

  _itiRowsCache = (window.ITI_MASTER_DATA || []).map(iti => {
    const info = byIti[iti.itiName.trim().toLowerCase()];
    return {
      ...iti,
      studentCount: info ? info.count : 0,
      trades: info ? Array.from(info.trades) : []
    };
  });

  const activeCount = _itiRowsCache.filter(i => i.studentCount > 0).length;
  document.getElementById('itiKpiTotal').textContent = _itiRowsCache.length;
  document.getElementById('itiKpiActive').textContent = activeCount;
  document.getElementById('itiKpiStudents').textContent = allStudents.length;

  filterItiDirectory();
}

function filterItiDirectory() {
  const q = (document.getElementById('itiSearch')?.value || '').trim().toLowerCase();
  const dist = document.getElementById('itiDistrictFilter')?.value || '';
  const type = document.getElementById('itiTypeFilter')?.value || '';

  const rows = _itiRowsCache.filter(i => {
    if (dist && i.district !== dist) return false;
    if (type && i.itiType !== type) return false;
    if (q && !`${i.itiName} ${i.district}`.toLowerCase().includes(q)) return false;
    return true;
  });

  document.getElementById('itiDirectoryBody').innerHTML = rows.map((i, idx) => {
    const typeCls = i.itiType.includes('Women') ? 'women' : i.itiType.includes('Private') ? 'private' : 'govt';
    const statusBadge = i.studentCount > 0
      ? '<span class="status-badge active">✓ Active</span>'
      : '<span class="status-badge pending">⏳ Pending Data</span>';
    return `
      <tr>
        <td>${idx + 1}</td>
        <td><strong>${escapeHtml(i.itiName)}</strong></td>
        <td>${escapeHtml(i.district)}</td>
        <td><span class="type-badge ${typeCls}">${escapeHtml(i.itiType)}</span></td>
        <td style="font-weight:800; color:#fef08a;">${i.studentCount}</td>
        <td>${i.trades.length ? escapeHtml(i.trades.join(', ')) : '—'}</td>
        <td>${statusBadge}</td>
      </tr>`;
  }).join('') || '<tr><td colspan="7" class="text-center py-4">No ITIs match filters.</td></tr>';
}

function exportItiDirectoryExcel() {
  if (!window.XLSX || !_itiRowsCache.length) return;
  const wb = XLSX.utils.book_new();
  const rows = [
    ['S.No', 'ITI Name', 'District', 'ITI Type', 'Registered Students', 'Active Trades'],
    ..._itiRowsCache.map((i, idx) => [idx + 1, i.itiName, i.district, i.itiType, i.studentCount, i.trades.join(', ')])
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Punjab ITIs');
  XLSX.writeFile(wb, `Punjab_ITI_Directory_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

// ── VIEW STUDENT MODAL & A4 PDF SLIP ────────────────────────────
function viewStudentModal(id) {
  const s = allStudents.find(x => x.id === id);
  if (!s) return;
  const avatarHtml = s.photoBase64
    ? `<img src="${escapeHtml(s.photoBase64)}" alt="Student Photo" style="width:92px;height:110px;object-fit:cover;border-radius:10px;border:2px solid #ec4899;box-shadow:0 4px 12px rgba(29,78,216,0.18);">`
    : `<div style="width:92px;height:110px;border-radius:10px;border:2px dashed #93c5fd;background:#fefce8;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:11px;text-align:center;color:#1e3a8a;">No Profile<br>Photo</div>`;
  document.getElementById('studentDetailBody').innerHTML = `
    <div class="d-flex align-items-center gap-3 mb-3 pb-3" style="border-bottom:2px dashed rgba(24,24,27,0.2);">
      ${avatarHtml}
      <div>
        <div class="mb-1 d-flex align-items-center gap-2 flex-wrap">
          <span class="id-badge">${escapeHtml(s.id)}</span>
          <span class="badge bg-warning-subtle text-dark border border-warning-subtle">🏷️ ${escapeHtml(s.batch || '—')}</span>
          <span class="badge bg-primary-subtle text-primary border border-primary-subtle">📅 Submitted: ${escapeHtml(getStudentSubmissionDateTime(s))}</span>
        </div>
        <h5 class="mb-0 fw-bold">${escapeHtml(s.name)}</h5>
        <div class="small text-muted fw-bold">${escapeHtml(s.tradeName)} · ${escapeHtml(s.session || '—')}</div>
        ${(adminToken && s.photoDriveUrl) ? `<a href="${escapeHtml(s.photoDriveUrl)}" target="_blank" rel="noopener noreferrer" class="small fw-semibold text-primary text-decoration-none">↗ Open Photo in Google Drive</a>` : ''}
      </div>
    </div>
    <div class="row g-3 small">
      <div class="col-md-6"><strong>Father / Mother:</strong> ${escapeHtml(s.fatherName)} / ${escapeHtml(s.motherName || '—')}</div>
      <div class="col-md-6"><strong>DOB / Gender / Cat:</strong> ${escapeHtml(formatDobDisplay(s.dob))} · ${escapeHtml(s.gender)} · ${escapeHtml(s.category)}</div>
      <div class="col-md-6"><strong>District:</strong> ${escapeHtml(s.district)}</div>
      <div class="col-md-6"><strong>ITI Institute:</strong> ${escapeHtml(s.itiName)} (${escapeHtml(s.itiType)})</div>
      <div class="col-md-4"><strong>Aadhaar:</strong> ${adminToken ? escapeHtml(s.aadhaar || '—') : escapeHtml(maskAadhaar(s.aadhaar))}</div>
      <div class="col-md-4"><strong>PRN (SIDH):</strong> ${escapeHtml(s.prnNo || '—')}</div>
      <div class="col-md-4"><strong>APAAR ID:</strong> ${escapeHtml(s.apaarNo || '—')}</div>
      <div class="col-md-4"><strong>Area Type:</strong> ${escapeHtml(s.areaType)}</div>
      <div class="col-md-4"><strong>Career Goal:</strong> ${escapeHtml(s.careerGoal)}</div>
      <div class="col-md-4"><strong>Mobile:</strong> ${adminToken ? escapeHtml(s.mobile || '—') : escapeHtml(maskMobile(s.mobile))}</div>
      <div class="col-md-12"><strong>Email:</strong> ${adminToken ? escapeHtml(s.email || '—') : '—'}</div>
      <div class="col-12"><strong>Address:</strong> ${escapeHtml(s.address)} ${s.pinCode ? `- ${escapeHtml(s.pinCode)}` : ''}</div>
    </div>`;
  document.getElementById('modalEditStudentBtn').classList.toggle('d-none', !adminToken);
  document.getElementById('modalEditStudentBtn').onclick = () => {
    bootstrap.Modal.getInstance(document.getElementById('studentDetailModal'))?.hide();
    openEditModal(s.id);
  };
  document.getElementById('modalDownloadPdfBtn').onclick = () => downloadPDF(s.id, s);
  new bootstrap.Modal(document.getElementById('studentDetailModal')).show();
}

let editStudentDraftPhoto = '';

function updateEditStudentPhotoUI(dataUrl) {
  editStudentDraftPhoto = dataUrl || '';
  const prev = document.getElementById('editStudentPhotoPreview');
  const empty = document.getElementById('editStudentNoPhoto');
  const editBtn = document.getElementById('editStudentPhotoEditorBtn');
  const clrBtn = document.getElementById('clearEditStudentPhotoBtn');
  if (editStudentDraftPhoto) {
    if (prev) { prev.src = editStudentDraftPhoto; prev.style.display = 'block'; }
    if (empty) empty.classList.add('d-none');
    if (editBtn) editBtn.classList.remove('d-none');
    if (clrBtn) clrBtn.classList.remove('d-none');
  } else {
    if (prev) { prev.removeAttribute('src'); prev.style.display = 'none'; }
    if (empty) empty.classList.remove('d-none');
    if (editBtn) editBtn.classList.add('d-none');
    if (clrBtn) clrBtn.classList.add('d-none');
  }
}

function openAdminStudentPhotoEditor() {
  if (!editStudentDraftPhoto) return;
  openPhotoEditor(editStudentDraftPhoto, { maxDim: 500, aspect: 'orig' }, editedUrl => {
    updateEditStudentPhotoUI(editedUrl);
  });
}

function clearAdminStudentPhoto() {
  const f = document.getElementById('editStudentPhotoFile');
  if (f) f.value = '';
  updateEditStudentPhotoUI('');
}

function openEditModal(id) {
  const s = allStudents.find(x => x.id === id);
  if (!s) return;
  document.getElementById('editStudentId').value = s.id;
  document.getElementById('editName').value = s.name || '';
  document.getElementById('editFatherName').value = s.fatherName || '';
  setDobDropdowns('editDobDay', 'editDobMonth', 'editDobYear', s.dob);
  document.getElementById('editDistrict').value = s.district || '';
  document.getElementById('editItiName').value = s.itiName || '';
  document.getElementById('editTrade').value = s.tradeName || '';
  const editBatchEl = document.getElementById('editBatch');
  if (editBatchEl) editBatchEl.value = s.batch || '';
  document.getElementById('editGender').value = s.gender || 'Female';
  document.getElementById('editCategory').value = s.category || 'General';
  document.getElementById('editAadhaar').value = s.aadhaar || '';
  document.getElementById('editPrnNo').value = s.prnNo || '';
  document.getElementById('editApaarNo').value = s.apaarNo || '';
  document.getElementById('editArea').value = s.areaType || 'Rural';
  document.getElementById('editCareer').value = s.careerGoal || 'Job Placement';
  document.getElementById('editMobile').value = s.mobile || '';
  document.getElementById('editAddress').value = s.address || '';
  const f = document.getElementById('editStudentPhotoFile');
  if (f) f.value = '';
  updateEditStudentPhotoUI(s.photoBase64 || '');
  new bootstrap.Modal(document.getElementById('editStudentModal')).show();
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('editStudentPhotoFile')?.addEventListener('change', async e => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const dataUrl = await compressUploadedFile(file);
    updateEditStudentPhotoUI(dataUrl);
  });

  document.getElementById('editStudentForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const id = document.getElementById('editStudentId').value;
    const tradeEl = document.getElementById('editTrade');
    const tradeOpt = tradeEl.selectedOptions[0];
    const dob = getDobFromDropdowns('editDobDay', 'editDobMonth', 'editDobYear');
    if (!dob) return alert('Please select a valid Date of Birth (DD / MM / YYYY).');
    const aadhaar = document.getElementById('editAadhaar').value.trim();
    if (!/^[0-9]{12}$/.test(aadhaar)) return alert('Aadhaar Number is compulsory and must be 12 digits.');
    const apaarNo = document.getElementById('editApaarNo').value.trim();
    if (apaarNo && !/^[0-9]{12}$/.test(apaarNo)) return alert('APAAR Number must be 12 digits if entered.');
    try {
      await updateStudentRecord(id, {
        name: document.getElementById('editName').value.trim(),
        fatherName: document.getElementById('editFatherName').value.trim(),
        dob,
        district: document.getElementById('editDistrict').value,
        itiName: document.getElementById('editItiName').value.trim(),
        tradeName: tradeEl.value,
        tradeCode: tradeOpt?.dataset?.code || '',
        tradeSector: tradeOpt?.dataset?.sector || '',
        batch: document.getElementById('editBatch')?.value || '',
        gender: document.getElementById('editGender').value,
        category: document.getElementById('editCategory').value,
        aadhaar,
        prnNo: document.getElementById('editPrnNo').value.trim(),
        apaarNo,
        areaType: document.getElementById('editArea').value,
        careerGoal: document.getElementById('editCareer').value,
        mobile: document.getElementById('editMobile').value.trim(),
        address: document.getElementById('editAddress').value.trim(),
        photoBase64: editStudentDraftPhoto
      });
      bootstrap.Modal.getInstance(document.getElementById('editStudentModal'))?.hide();
      renderDashboard(allStudents);
      applyClassification();
      if (!document.getElementById('adminTabContainer').classList.contains('d-none')) {
        renderAdminTable();
      }
    } catch (err) {
      alert('Failed to update student: ' + err.message);
    }
  });
});

async function downloadPDF(id, directRecord = null) {
  const item = directRecord || allStudents.find(s => s.id === id);
  if (!item) return alert('Student record not found.');
  if (!window.html2canvas || !window.jspdf) return alert('PDF libraries are still loading.');

  const setText = (elId, val) => {
    const el = document.getElementById(elId);
    if (el) el.textContent = (val !== undefined && val !== null && String(val).trim() !== '') ? String(val) : '—';
  };

  setText('pdfId', item.id);
  setText('pdfSubmissionDate', getStudentSubmissionDate(item));
  setText('pdfSession', item.session || '—');
  setText('pdfDistrict', item.district);
  setText('pdfName', item.name);
  setText('pdfParents', `${item.fatherName || '—'} / ${item.motherName || '—'}`);
  setText('pdfDobGender', `${formatDobDisplay(item.dob)} | ${item.gender || '—'}`);
  setText('pdfCatArea', `${item.category || '—'} | ${item.areaType || '—'}`);
  setText('pdfItiName', item.itiName);
  setText('pdfItiType', item.itiType || '—');
  setText('pdfBatch', item.batch || '—');
  setText('pdfTrade', item.tradeName);
  setText('pdfPrnNo', item.prnNo || '—');
  setText('pdfApaarNo', item.apaarNo || '—');
  setText('pdfCareer', item.careerGoal);
  setText('pdfMobile', item.mobile);
  setText('pdfEmail', item.email || '—');
  setText('pdfAadhaar', item.aadhaar || '—');
  setText('pdfPin', item.pinCode || '—');
  setText('pdfAddress', item.address);

  const photoEl = document.getElementById('pdfPhoto');
  const photoPh = document.getElementById('pdfPhotoPlaceholder');

  if (item.photoBase64) {
    photoEl.src = await resolveEditableDataUrl(item.photoBase64);
    photoEl.style.display = 'block';
    photoPh.style.display = 'none';
  } else {
    photoEl.style.display = 'none';
    photoPh.style.display = 'block';
  }

  const wrapper = document.getElementById('pdfWrapper');
  const template = document.getElementById('pdfTemplate');
  wrapper.style.left = '0';
  wrapper.style.zIndex = '99999';

  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  try {
    const canvas = await html2canvas(template, { scale: 2, width: 794, height: 1122, backgroundColor: '#ffffff', useCORS: true });
    const pdf = new jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.96), 'JPEG', 0, 0, 210, 297);
    const safeName = String(item.name || 'Student').replace(/[^\w\s-]/g, '').replace(/\s+/g, '_');
    pdf.save(`${item.id}_${safeName}_ITI_Slip.pdf`);
  } finally {
    wrapper.style.left = '-10000px';
    wrapper.style.zIndex = '-1';
  }
}

// ── UNIVERSAL PHOTO EDITOR (ROTATE, FLIP, ZOOM, PAN, BRIGHTNESS, CONTRAST) ──
const _photoEditor = {
  img: null,
  rotate: 0,
  flipH: false,
  flipV: false,
  zoom: 1,
  panX: 0,
  panY: 0,
  brightness: 100,
  contrast: 100,
  aspect: 'orig',
  maxDim: 800,
  onApply: null,
  dragging: false,
  lastX: 0,
  lastY: 0
};

async function openPhotoEditor(dataUrl, opts = {}, onApplyCallback = null) {
  if (!dataUrl) return;
  const safeSrc = await resolveEditableDataUrl(dataUrl);
  const img = new Image();
  if (/^https?:\/\//i.test(safeSrc)) img.crossOrigin = 'anonymous';
  img.onload = () => {
    _photoEditor.img = img;
    _photoEditor.maxDim = opts.maxDim || 800;
    _photoEditor.onApply = onApplyCallback;
    _photoEditor.rotate = 0;
    _photoEditor.flipH = false;
    _photoEditor.flipV = false;
    _photoEditor.zoom = 1;
    _photoEditor.panX = 0;
    _photoEditor.panY = 0;
    _photoEditor.brightness = 100;
    _photoEditor.contrast = 100;
    _photoEditor.aspect = opts.aspect || 'orig';
    syncPhotoEditorControls();
    renderPhotoEditorCanvas();
    new bootstrap.Modal(document.getElementById('photoEditorModal')).show();
  };
  img.src = safeSrc;
}

function syncPhotoEditorControls() {
  const aspectEl = document.getElementById('editorAspectSelect');
  const zoomEl = document.getElementById('editorZoomRange');
  const brightEl = document.getElementById('editorBrightRange');
  const contrastEl = document.getElementById('editorContrastRange');
  if (aspectEl) aspectEl.value = _photoEditor.aspect;
  if (zoomEl) zoomEl.value = String(_photoEditor.zoom);
  if (brightEl) brightEl.value = String(_photoEditor.brightness);
  if (contrastEl) contrastEl.value = String(_photoEditor.contrast);
  const zv = document.getElementById('editorZoomVal');
  const bv = document.getElementById('editorBrightVal');
  const cv = document.getElementById('editorContrastVal');
  if (zv) zv.textContent = Number(_photoEditor.zoom).toFixed(2).replace(/\.00$/, '.0') + '×';
  if (bv) bv.textContent = _photoEditor.brightness + '%';
  if (cv) cv.textContent = _photoEditor.contrast + '%';
}

function editorComputeCanvasSize(targetMax = 480) {
  const img = _photoEditor.img;
  if (!img) return { cw: 400, ch: 300, iw: 400, ih: 300 };
  const quarterTurn = Math.abs(_photoEditor.rotate) % 180 === 90;
  const iw = quarterTurn ? img.naturalHeight : img.naturalWidth;
  const ih = quarterTurn ? img.naturalWidth : img.naturalHeight;

  let ratio = iw / Math.max(1, ih);
  if (_photoEditor.aspect === '1:1') ratio = 1;
  else if (_photoEditor.aspect === '4:5') ratio = 4 / 5;
  else if (_photoEditor.aspect === '16:9') ratio = 16 / 9;

  const cw = ratio >= 1 ? targetMax : Math.round(targetMax * ratio);
  const ch = ratio >= 1 ? Math.round(targetMax / ratio) : targetMax;
  return { cw: Math.max(1, cw), ch: Math.max(1, ch), iw, ih };
}

function drawEditedImageOnCanvas(canvas, targetMax) {
  const img = _photoEditor.img;
  if (!canvas || !img) return;
  const { cw, ch, iw, ih } = editorComputeCanvasSize(targetMax);
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, cw, ch);

  ctx.save();
  ctx.filter = `brightness(${_photoEditor.brightness}%) contrast(${_photoEditor.contrast}%)`;
  const coverScale = Math.max(cw / iw, ch / ih) * _photoEditor.zoom;
  const offsetScale = targetMax / 480;
  ctx.translate(cw / 2 + _photoEditor.panX * offsetScale, ch / 2 + _photoEditor.panY * offsetScale);
  ctx.rotate((_photoEditor.rotate * Math.PI) / 180);
  ctx.scale((_photoEditor.flipH ? -1 : 1) * coverScale, (_photoEditor.flipV ? -1 : 1) * coverScale);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  ctx.restore();
}

function renderPhotoEditorCanvas() {
  drawEditedImageOnCanvas(document.getElementById('photoEditorCanvas'), 480);
}

function editorRotate(deg) {
  _photoEditor.rotate = (_photoEditor.rotate + deg + 360) % 360;
  renderPhotoEditorCanvas();
}

function editorFlip(axis) {
  if (axis === 'h') _photoEditor.flipH = !_photoEditor.flipH;
  if (axis === 'v') _photoEditor.flipV = !_photoEditor.flipV;
  renderPhotoEditorCanvas();
}

function editorSetAspect(val) {
  _photoEditor.aspect = val;
  _photoEditor.panX = 0;
  _photoEditor.panY = 0;
  renderPhotoEditorCanvas();
}

function editorUpdateControl() {
  _photoEditor.zoom = parseFloat(document.getElementById('editorZoomRange')?.value || '1');
  _photoEditor.brightness = parseInt(document.getElementById('editorBrightRange')?.value || '100', 10);
  _photoEditor.contrast = parseInt(document.getElementById('editorContrastRange')?.value || '100', 10);
  syncPhotoEditorControls();
  renderPhotoEditorCanvas();
}

function resetPhotoEditor() {
  _photoEditor.rotate = 0;
  _photoEditor.flipH = false;
  _photoEditor.flipV = false;
  _photoEditor.zoom = 1;
  _photoEditor.panX = 0;
  _photoEditor.panY = 0;
  _photoEditor.brightness = 100;
  _photoEditor.contrast = 100;
  _photoEditor.aspect = 'orig';
  syncPhotoEditorControls();
  renderPhotoEditorCanvas();
}

function applyPhotoEditor() {
  if (!_photoEditor.img) return;
  const out = document.createElement('canvas');
  drawEditedImageOnCanvas(out, _photoEditor.maxDim || 800);
  const dataUrl = out.toDataURL('image/jpeg', 0.86);
  bootstrap.Modal.getInstance(document.getElementById('photoEditorModal'))?.hide();
  if (typeof _photoEditor.onApply === 'function') {
    _photoEditor.onApply(dataUrl);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const canvas = document.getElementById('photoEditorCanvas');
  if (canvas) {
    const startDrag = (x, y) => { _photoEditor.dragging = true; _photoEditor.lastX = x; _photoEditor.lastY = y; canvas.style.cursor = 'grabbing'; };
    const moveDrag = (x, y) => {
      if (!_photoEditor.dragging) return;
      _photoEditor.panX += (x - _photoEditor.lastX);
      _photoEditor.panY += (y - _photoEditor.lastY);
      _photoEditor.lastX = x;
      _photoEditor.lastY = y;
      renderPhotoEditorCanvas();
    };
    const endDrag = () => { _photoEditor.dragging = false; canvas.style.cursor = 'grab'; };

    canvas.addEventListener('mousedown', e => startDrag(e.clientX, e.clientY));
    window.addEventListener('mousemove', e => moveDrag(e.clientX, e.clientY));
    window.addEventListener('mouseup', endDrag);
    canvas.addEventListener('touchstart', e => { if (e.touches[0]) { e.preventDefault(); startDrag(e.touches[0].clientX, e.touches[0].clientY); } }, { passive: false });
    canvas.addEventListener('touchmove', e => { if (e.touches[0]) { e.preventDefault(); moveDrag(e.touches[0].clientX, e.touches[0].clientY); } }, { passive: false });
    canvas.addEventListener('touchend', endDrag);
  }

  document.getElementById('photoEditorModal')?.addEventListener('hidden.bs.modal', () => {
    if (document.querySelector('.modal.show')) {
      document.body.classList.add('modal-open');
    }
  });
});
