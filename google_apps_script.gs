/**
 * Google Apps Script — Shared Database Backend for GitHub Pages Deployment
 * Sheets managed automatically:
 *   1. Students     (student records + photoBase64)
 *   2. Highlights   (Portal Highlights: Group Photo, Classroom Photo, Lab, Events)
 *   3. ITIColleges  (Admin-configured ITI college dropdown list)
 *
 * Setup / Update Steps:
 * 1. Open your Google Sheet -> Extensions -> Apps Script
 * 2. Paste this full code and Save
 * 3. Deploy -> Manage deployments -> Edit (pencil) -> New version -> Deploy
 *    (Execute as: Me, Who has access: Anyone)
 */

const SHEET_NAME = 'Students';
const HIGHLIGHTS_SHEET = 'Highlights';
const ITIS_SHEET = 'ITIColleges';

const HEADERS = [
  'id', 'timestamp', 'state', 'district', 'itiCode', 'itiName', 'itiType',
  'tradeCode', 'tradeName', 'tradeSector', 'session', 'name', 'fatherName',
  'motherName', 'dob', 'gender', 'category', 'aadhaar', 'prnNo', 'apaarNo',
  'areaType', 'careerGoal', 'mobile', 'email', 'address', 'pinCode', 'photoBase64'
];

const HIGHLIGHT_HEADERS = [
  'id', 'title', 'category', 'itiName', 'district', 'caption', 'imageBase64', 'createdAt'
];

const ITI_HEADERS = ['id', 'district', 'itiName', 'itiType'];

const DEFAULT_ITIS = [
  ['1', 'RUPNAGAR', 'Govt. ITI (W) Morinda', 'Govt. ITI (Women)'],
  ['2', 'RUPNAGAR', 'Govt. ITI Rupnagar', 'Govt. ITI'],
  ['3', 'RUPNAGAR', 'Govt. ITI (W) Rupnagar', 'Govt. ITI (Women)'],
  ['4', 'RUPNAGAR', 'Govt. ITI Anandpur Sahib', 'Govt. ITI'],
  ['5', 'S.A.S NAGAR', 'Govt. ITI (W) Kharar', 'Govt. ITI (Women)'],
  ['6', 'S.A.S NAGAR', 'Govt. ITI (W) S.B.S', 'Govt. ITI (Women)'],
  ['7', 'S.A.S NAGAR', 'Govt. ITI (W) SAS Nagar (Mohali)', 'Govt. ITI (Women)'],
  ['8', 'SBS NAGAR', 'Govt. ITI (W) SBS Nagar', 'Govt. ITI (Women)']
];

function getOrCreateSheet(name, expectedHeaders, seedRows) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(expectedHeaders);
    if (seedRows && seedRows.length) {
      seedRows.forEach(r => sheet.appendRow(r));
    }
    return sheet;
  }
  const lastCol = Math.max(1, sheet.getLastColumn());
  const existingHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  expectedHeaders.forEach(h => {
    if (existingHeaders.indexOf(h) === -1) {
      sheet.getRange(1, sheet.getLastColumn() + 1).setValue(h);
      existingHeaders.push(h);
    }
  });
  return sheet;
}

function sheetRowsToObjects(sheet, reverseOrder) {
  const rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return [];
  const headers = rows[0].map(String);
  const objs = rows.slice(1).map(row => {
    const obj = {};
    headers.forEach((h, i) => { obj[h] = row[i]; });
    return obj;
  });
  return reverseOrder ? objs.reverse() : objs;
}

function doGet(e) {
  const action = (e && e.parameter && e.parameter.action) ? String(e.parameter.action) : 'list';

  if (action === 'listHighlights') {
    const sheet = getOrCreateSheet(HIGHLIGHTS_SHEET, HIGHLIGHT_HEADERS);
    return jsonOut({ status: 'success', highlights: sheetRowsToObjects(sheet, true) });
  }

  if (action === 'listItis') {
    const sheet = getOrCreateSheet(ITIS_SHEET, ITI_HEADERS, DEFAULT_ITIS);
    return jsonOut({ status: 'success', itis: sheetRowsToObjects(sheet, false) });
  }

  const sheet = getOrCreateSheet(SHEET_NAME, HEADERS);
  return jsonOut(sheetRowsToObjects(sheet, true));
}

function doPost(e) {
  const body = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : '{}');
  const action = body.action || 'create';

  // ── PORTAL HIGHLIGHTS ACTIONS ─────────────────────────────────
  if (action === 'createHighlight' || action === 'createHighlights') {
    const sheet = getOrCreateSheet(HIGHLIGHTS_SHEET, HIGHLIGHT_HEADERS);
    const items = Array.isArray(body.items) ? body.items : [body];
    const ts = new Date().toISOString();
    items.forEach(it => {
      if (!it || !it.imageBase64) return;
      const id = 'HL-' + Math.random().toString(36).slice(2, 10).toUpperCase();
      const rec = {
        id,
        title: String(it.title || 'Campus Highlight').trim(),
        category: String(it.category || 'Group Photo').trim(),
        itiName: String(it.itiName || '').trim(),
        district: String(it.district || '').trim().toUpperCase(),
        caption: String(it.caption || '').trim(),
        imageBase64: String(it.imageBase64).slice(0, 49500),
        createdAt: ts
      };
      sheet.appendRow(HIGHLIGHT_HEADERS.map(h => rec[h] || ''));
    });
    return jsonOut({ status: 'success', highlights: sheetRowsToObjects(sheet, true) });
  }

  if (action === 'updateHighlight' && body.id) {
    const sheet = getOrCreateSheet(HIGHLIGHTS_SHEET, HIGHLIGHT_HEADERS);
    const rows = sheet.getDataRange().getValues();
    const headers = rows[0].map(String);
    const idIdx = headers.indexOf('id');
    for (let r = 1; r < rows.length; r++) {
      if (String(rows[r][idIdx]) === String(body.id)) {
        headers.forEach((h, c) => {
          if (h !== 'id' && h !== 'createdAt' && body[h] !== undefined) {
            const val = h === 'imageBase64' ? String(body[h]).slice(0, 49500) : body[h];
            sheet.getRange(r + 1, c + 1).setValue(val);
          }
        });
        return jsonOut({ status: 'success', highlights: sheetRowsToObjects(sheet, true) });
      }
    }
    return jsonOut({ status: 'error', message: 'Highlight not found' });
  }

  if (action === 'deleteHighlight' && body.id) {
    const sheet = getOrCreateSheet(HIGHLIGHTS_SHEET, HIGHLIGHT_HEADERS);
    const rows = sheet.getDataRange().getValues();
    const idIdx = rows[0].map(String).indexOf('id');
    for (let r = rows.length - 1; r >= 1; r--) {
      if (String(rows[r][idIdx]) === String(body.id)) {
        sheet.deleteRow(r + 1);
        return jsonOut({ status: 'success', highlights: sheetRowsToObjects(sheet, true) });
      }
    }
    return jsonOut({ status: 'error', message: 'Highlight not found' });
  }

  // ── ITI COLLEGES ACTIONS ──────────────────────────────────────
  if (action === 'saveItis') {
    const sheet = getOrCreateSheet(ITIS_SHEET, ITI_HEADERS, DEFAULT_ITIS);
    if (body.reset) {
      if (sheet.getLastRow() > 1) sheet.deleteRows(2, sheet.getLastRow() - 1);
      DEFAULT_ITIS.forEach(r => sheet.appendRow(r));
      return jsonOut({ status: 'success', itis: sheetRowsToObjects(sheet, false) });
    }
    if (body.replace && sheet.getLastRow() > 1) {
      sheet.deleteRows(2, sheet.getLastRow() - 1);
    }
    const existing = sheetRowsToObjects(sheet, false);
    const seen = {};
    existing.forEach(x => {
      seen[String(x.district).toUpperCase() + '||' + String(x.itiName).toLowerCase()] = true;
    });
    const list = Array.isArray(body.colleges) ? body.colleges : [];
    list.forEach(c => {
      const dist = String(c.district || '').trim().toUpperCase();
      const name = String(c.itiName || '').trim();
      const type = String(c.itiType || 'Govt. ITI').trim() || 'Govt. ITI';
      if (!dist || !name) return;
      const key = dist + '||' + name.toLowerCase();
      if (seen[key]) return;
      seen[key] = true;
      sheet.appendRow([String(Date.now() + Math.floor(Math.random() * 1000)), dist, name, type]);
    });
    return jsonOut({ status: 'success', itis: sheetRowsToObjects(sheet, false) });
  }

  if (action === 'deleteIti') {
    const sheet = getOrCreateSheet(ITIS_SHEET, ITI_HEADERS, DEFAULT_ITIS);
    const rows = sheet.getDataRange().getValues();
    const headers = rows[0].map(String);
    const idIdx = headers.indexOf('id');
    const distIdx = headers.indexOf('district');
    const nameIdx = headers.indexOf('itiName');
    for (let r = rows.length - 1; r >= 1; r--) {
      const matchId = body.id && String(rows[r][idIdx]) === String(body.id);
      const matchName = body.itiName && String(rows[r][nameIdx]).toLowerCase() === String(body.itiName).toLowerCase()
        && (!body.district || String(rows[r][distIdx]).toUpperCase() === String(body.district).toUpperCase());
      if (matchId || matchName) {
        sheet.deleteRow(r + 1);
        return jsonOut({ status: 'success', itis: sheetRowsToObjects(sheet, false) });
      }
    }
    return jsonOut({ status: 'error', message: 'College not found' });
  }

  // ── STUDENTS ACTIONS ──────────────────────────────────────────
  const sheet = getOrCreateSheet(SHEET_NAME, HEADERS);

  if (action === 'create') {
    const id = 'ITI-PB-' + Math.floor(100000 + Math.random() * 900000);
    const ts = new Date().toISOString();
    const record = { id, timestamp: ts, state: 'PUNJAB', ...body };
    if (record.photoBase64) record.photoBase64 = String(record.photoBase64).slice(0, 49500);
    sheet.appendRow(HEADERS.map(h => record[h] || ''));
    return jsonOut({ status: 'success', id, student: record });
  }

  const rows = sheet.getDataRange().getValues();
  const headers = rows[0].map(String);
  const idIdx = headers.indexOf('id');

  if (action === 'update' && body.id) {
    for (let r = 1; r < rows.length; r++) {
      if (String(rows[r][idIdx]) === String(body.id)) {
        headers.forEach((h, c) => {
          if (body[h] !== undefined) {
            const val = h === 'photoBase64' ? String(body[h]).slice(0, 49500) : body[h];
            sheet.getRange(r + 1, c + 1).setValue(val);
          }
        });
        return jsonOut({ status: 'success' });
      }
    }
    return jsonOut({ status: 'error', message: 'Not found' });
  }

  if (action === 'delete' && body.id) {
    for (let r = rows.length - 1; r >= 1; r--) {
      if (String(rows[r][idIdx]) === String(body.id)) {
        sheet.deleteRow(r + 1);
        return jsonOut({ status: 'success' });
      }
    }
    return jsonOut({ status: 'error', message: 'Not found' });
  }

  return jsonOut({ status: 'error', message: 'Unsupported action' });
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
