/**
 * Google Apps Script — Shared Google Sheet + Google Drive Backend
 * Saves Student Profiles, ITI Colleges, and Portal Highlights in Google Sheets,
 * and stores actual uploaded image files (.jpg/.png) in Google Drive folders:
 *   Google Drive / Punjab ITI Portal Photos / Student Profiles
 *   Google Drive / Punjab ITI Portal Photos / Portal Highlights
 *
 * Setup / Update Steps:
 * 1. Open your Google Sheet -> Extensions -> Apps Script
 * 2. Paste this full code and Save
 * 3. Click "Run" once on `authorizeDrive` at the top -> Review Permissions -> Allow
 * 4. Deploy -> Manage deployments -> Edit (pencil) -> Version: New version -> Deploy
 *    (Execute as: Me, Who has access: Anyone)
 */

const SHEET_NAME = 'Students';
const HIGHLIGHTS_SHEET = 'Highlights';
const ITIS_SHEET = 'ITIColleges';

const DRIVE_ROOT_FOLDER = 'Punjab ITI Portal Photos';
const DRIVE_STUDENT_FOLDER = 'Student Profiles';
const DRIVE_HIGHLIGHT_FOLDER = 'Portal Highlights';

const HEADERS = [
  'id', 'timestamp', 'state', 'district', 'itiCode', 'itiName', 'itiType',
  'tradeCode', 'tradeName', 'tradeSector', 'session', 'name', 'fatherName',
  'motherName', 'dob', 'gender', 'category', 'aadhaar', 'prnNo', 'apaarNo',
  'areaType', 'careerGoal', 'mobile', 'email', 'address', 'pinCode',
  'photoBase64', 'photoDriveUrl', 'submissionDate', 'batch'
];

const BATCH_1_CUTOFF_ISO = '2026-12-12';

const HIGHLIGHT_HEADERS = [
  'id', 'title', 'category', 'itiName', 'district', 'caption',
  'imageBase64', 'driveUrl', 'createdAt'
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
  ['8', 'SBS NAGAR', 'Govt. ITI (W) SBS Nagar', 'Govt. ITI (Women)'],
  ['9', 'AMRITSAR', 'Govt. Art & Craft Teacher Training Institute Amritsar', 'Govt. ITI'],
  ['10', 'FARIDKOT', 'Govt. I.T.I. (W) Jaiton', 'Govt. ITI (Women)'],
  ['11', 'FARIDKOT', 'Govt. I.T.I. (W) Kotakpura', 'Govt. ITI (Women)'],
  ['12', 'FATEHGARH SAHIB', 'Govt. I.T.I. (W) Sirhind at Jalbehra', 'Govt. ITI (Women)'],
  ['13', 'GURDASPUR', 'Govt. I.T.I. (W) Gurdaspur', 'Govt. ITI (Women)'],
  ['14', 'LUDHIANA', 'Govt. I.T.I. (W) Khanna Bullepur', 'Govt. ITI (Women)'],
  ['15', 'LUDHIANA', 'Govt. I.T.I. (W) Samrala', 'Govt. ITI (Women)']
];

/** Run this function once in the Apps Script Editor to authorize Google Drive access. */
function authorizeDrive() {
  getOrCreateDriveSubfolder(DRIVE_STUDENT_FOLDER);
  getOrCreateDriveSubfolder(DRIVE_HIGHLIGHT_FOLDER);
  getOrCreateSheet(SHEET_NAME, HEADERS);
  getOrCreateSheet(HIGHLIGHTS_SHEET, HIGHLIGHT_HEADERS);
  getOrCreateSheet(ITIS_SHEET, ITI_HEADERS, DEFAULT_ITIS);
  Logger.log('Authorized Sheets & Google Drive successfully!');
}

function getOrCreateSheet(name, expectedHeaders, seedRows) {
  if (!name || !Array.isArray(expectedHeaders) || !expectedHeaders.length) {
    return authorizeDrive();
  }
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

function getOrCreateDriveSubfolder(subName) {
  const rootIter = DriveApp.getFoldersByName(DRIVE_ROOT_FOLDER);
  const rootFolder = rootIter.hasNext() ? rootIter.next() : DriveApp.createFolder(DRIVE_ROOT_FOLDER);
  const subIter = rootFolder.getFoldersByName(subName);
  return subIter.hasNext() ? subIter.next() : rootFolder.createFolder(subName);
}

function extractDriveFileId(url) {
  const s = String(url || '');
  let m = s.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (m) return m[1];
  m = s.match(/\/d\/([a-zA-Z0-9_-]+)/);
  return m ? m[1] : '';
}

function saveImageToDrive(imageInput, subFolderName, fileBaseName) {
  const val = String(imageInput || '').trim();
  if (!val) return { viewUrl: '', driveUrl: '', storage: 'none' };
  if (/^https?:\/\//i.test(val)) {
    const existingId = extractDriveFileId(val);
    return {
      viewUrl: val,
      driveUrl: existingId ? ('https://drive.google.com/file/d/' + existingId + '/view') : val,
      storage: 'url'
    };
  }
  const match = val.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return { viewUrl: val.slice(0, 49000), driveUrl: '', storage: 'sheet' };

  try {
    const mimeType = match[1];
    const ext = mimeType.indexOf('png') !== -1 ? 'png' : 'jpg';
    const bytes = Utilities.base64Decode(match[2]);
    const safeName = String(fileBaseName || 'photo').replace(/[^\w.-]+/g, '_') + '.' + ext;
    const folder = getOrCreateDriveSubfolder(subFolderName);
    const file = folder.createFile(Utilities.newBlob(bytes, mimeType, safeName));
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (shareErr) {
      try { file.setSharing(DriveApp.Access.ANYONE, DriveApp.Permission.VIEW); } catch (e2) {}
    }
    const fileId = file.getId();
    const maxWidth = subFolderName === DRIVE_HIGHLIGHT_FOLDER ? 1200 : 800;
    return {
      viewUrl: 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w' + maxWidth,
      driveUrl: 'https://drive.google.com/file/d/' + fileId + '/view',
      storage: 'drive'
    };
  } catch (driveErr) {
    if (val.length <= 49000) {
      return { viewUrl: val, driveUrl: '', storage: 'sheet', driveError: String(driveErr) };
    }
    const err = new Error('DRIVE_AUTH_REQUIRED: ' + driveErr.message);
    err.code = 'DRIVE_AUTH_REQUIRED';
    throw err;
  }
}

function trashDriveFileByUrl(url) {
  const fileId = extractDriveFileId(url);
  if (!fileId) return;
  try { DriveApp.getFileById(fileId).setTrashed(true); } catch (e) {}
}

function formatIstDate(val) {
  try {
    const dt = val instanceof Date ? val : (val ? new Date(val) : new Date());
    if (isNaN(dt.getTime())) return '';
    return Utilities.formatDate(dt, 'Asia/Kolkata', 'dd-MM-yyyy');
  } catch (e) {
    return '';
  }
}

function formatIstIsoDate(val) {
  try {
    const str = String(val || '').trim();
    const dmy = str.match(/^(\d{2})-(\d{2})-(\d{4})$/);
    if (dmy) return dmy[3] + '-' + dmy[2] + '-' + dmy[1];
    const dt = val instanceof Date ? val : (str ? new Date(str) : null);
    if (!dt || isNaN(dt.getTime())) return '';
    return Utilities.formatDate(dt, 'Asia/Kolkata', 'yyyy-MM-dd');
  } catch (e) {
    return '';
  }
}

function resolveAutoBatch(rec) {
  const existing = String((rec && rec.batch) || '').trim();
  if (existing) return existing;
  const iso = formatIstIsoDate((rec && (rec.submissionDate || rec.timestamp)) || '');
  if (iso && iso <= BATCH_1_CUTOFF_ISO) return 'Batch 1';
  return '';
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
  try {
    const action = (e && e.parameter && e.parameter.action) ? String(e.parameter.action) : 'list';

    if (action === 'listHighlights') {
      const sheet = getOrCreateSheet(HIGHLIGHTS_SHEET, HIGHLIGHT_HEADERS);
      return jsonOut({ status: 'success', highlights: sheetRowsToObjects(sheet, true) });
    }

    if (action === 'listItis') {
      const sheet = getOrCreateSheet(ITIS_SHEET, ITI_HEADERS, DEFAULT_ITIS);
      return jsonOut({ status: 'success', itis: sheetRowsToObjects(sheet, false) });
    }

    if (action === 'getFileData') {
      const fileId = extractDriveFileId((e && e.parameter && (e.parameter.id || e.parameter.url)) || '');
      if (!fileId) return jsonOut({ status: 'error', message: 'Missing file id' });
      const blob = DriveApp.getFileById(fileId).getBlob();
      const dataUrl = 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
      return jsonOut({ status: 'success', dataUrl });
    }

    const sheet = getOrCreateSheet(SHEET_NAME, HEADERS);
    const students = sheetRowsToObjects(sheet, true).map(s => {
      if (!s.submissionDate && s.timestamp) {
        s.submissionDate = formatIstDate(s.timestamp);
      }
      s.batch = resolveAutoBatch(s);
      return s;
    });
    return jsonOut(students);
  } catch (err) {
    return jsonOut({ status: 'error', message: err.message || String(err) });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : '{}');
    const action = body.action || 'create';

    // ── PORTAL HIGHLIGHTS ACTIONS ─────────────────────────────────
    if (action === 'createHighlight' || action === 'createHighlights') {
      const sheet = getOrCreateSheet(HIGHLIGHTS_SHEET, HIGHLIGHT_HEADERS);
      const items = Array.isArray(body.items) ? body.items : [body];
      const ts = new Date().toISOString();
      let storageMode = 'drive';
      items.forEach(it => {
        if (!it || !it.imageBase64) return;
        const id = 'HL-' + Math.random().toString(36).slice(2, 10).toUpperCase();
        const title = String(it.title || 'Campus Highlight').trim();
        const driveSaved = saveImageToDrive(it.imageBase64, DRIVE_HIGHLIGHT_FOLDER, id + '_' + title);
        if (driveSaved.storage === 'sheet') storageMode = 'sheet';
        const rec = {
          id,
          title,
          category: String(it.category || 'Group Photo').trim(),
          itiName: String(it.itiName || '').trim(),
          district: String(it.district || '').trim().toUpperCase(),
          caption: String(it.caption || '').trim(),
          imageBase64: driveSaved.viewUrl,
          driveUrl: driveSaved.driveUrl,
          createdAt: ts
        };
        sheet.appendRow(HIGHLIGHT_HEADERS.map(h => rec[h] || ''));
      });
      return jsonOut({ status: 'success', storage: storageMode, highlights: sheetRowsToObjects(sheet, true) });
    }

    if (action === 'updateHighlight' && body.id) {
      const sheet = getOrCreateSheet(HIGHLIGHTS_SHEET, HIGHLIGHT_HEADERS);
      const rows = sheet.getDataRange().getValues();
      const headers = rows[0].map(String);
      const idIdx = headers.indexOf('id');
      const imgIdx = headers.indexOf('imageBase64');
      const driveIdx = headers.indexOf('driveUrl');
      let storageMode = 'drive';
      for (let r = 1; r < rows.length; r++) {
        if (String(rows[r][idIdx]) === String(body.id)) {
          if (body.imageBase64 && String(body.imageBase64).indexOf('data:image/') === 0) {
            if (imgIdx !== -1 && rows[r][imgIdx]) trashDriveFileByUrl(rows[r][imgIdx]);
            const saved = saveImageToDrive(body.imageBase64, DRIVE_HIGHLIGHT_FOLDER, String(body.id) + '_' + String(body.title || 'Highlight'));
            storageMode = saved.storage;
            body.imageBase64 = saved.viewUrl;
            if (driveIdx !== -1) body.driveUrl = saved.driveUrl;
          }
          headers.forEach((h, c) => {
            if (h !== 'id' && h !== 'createdAt' && body[h] !== undefined) {
              sheet.getRange(r + 1, c + 1).setValue(body[h]);
            }
          });
          return jsonOut({ status: 'success', storage: storageMode, highlights: sheetRowsToObjects(sheet, true) });
        }
      }
      return jsonOut({ status: 'error', message: 'Highlight not found' });
    }

    if (action === 'deleteHighlight' && body.id) {
      const sheet = getOrCreateSheet(HIGHLIGHTS_SHEET, HIGHLIGHT_HEADERS);
      const rows = sheet.getDataRange().getValues();
      const headers = rows[0].map(String);
      const idIdx = headers.indexOf('id');
      const imgIdx = headers.indexOf('imageBase64');
      for (let r = rows.length - 1; r >= 1; r--) {
        if (String(rows[r][idIdx]) === String(body.id)) {
          if (imgIdx !== -1 && rows[r][imgIdx]) trashDriveFileByUrl(rows[r][imgIdx]);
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
      const now = new Date();
      const ts = now.toISOString();
      const submissionDate = String(body.submissionDate || '').trim() || formatIstDate(now);
      const record = { ...body, id, timestamp: ts, submissionDate, state: 'PUNJAB' };
      record.batch = resolveAutoBatch(record);
      if (record.photoBase64) {
        const saved = saveImageToDrive(record.photoBase64, DRIVE_STUDENT_FOLDER, id + '_' + String(record.name || 'Student'));
        record.photoBase64 = saved.viewUrl;
        record.photoDriveUrl = saved.driveUrl;
      }
      sheet.appendRow(HEADERS.map(h => record[h] || ''));
      return jsonOut({ status: 'success', id, student: record });
    }

    const rows = sheet.getDataRange().getValues();
    const headers = rows[0].map(String);
    const idIdx = headers.indexOf('id');
    const photoIdx = headers.indexOf('photoBase64');
    const photoDriveIdx = headers.indexOf('photoDriveUrl');

    if (action === 'update' && body.id) {
      for (let r = 1; r < rows.length; r++) {
        if (String(rows[r][idIdx]) === String(body.id)) {
          if (body.photoBase64 !== undefined) {
            if (String(body.photoBase64).indexOf('data:image/') === 0) {
              if (photoIdx !== -1 && rows[r][photoIdx]) trashDriveFileByUrl(rows[r][photoIdx]);
              const saved = saveImageToDrive(body.photoBase64, DRIVE_STUDENT_FOLDER, String(body.id) + '_' + String(body.name || 'Student'));
              body.photoBase64 = saved.viewUrl;
              if (photoDriveIdx !== -1) body.photoDriveUrl = saved.driveUrl;
            } else if (body.photoBase64 === '' && photoIdx !== -1 && rows[r][photoIdx]) {
              trashDriveFileByUrl(rows[r][photoIdx]);
              if (photoDriveIdx !== -1) body.photoDriveUrl = '';
            }
          }
          headers.forEach((h, c) => {
            if (body[h] !== undefined) sheet.getRange(r + 1, c + 1).setValue(body[h]);
          });
          return jsonOut({ status: 'success' });
        }
      }
      return jsonOut({ status: 'error', message: 'Not found' });
    }

    if (action === 'delete' && body.id) {
      for (let r = rows.length - 1; r >= 1; r--) {
        if (String(rows[r][idIdx]) === String(body.id)) {
          if (photoIdx !== -1 && rows[r][photoIdx]) trashDriveFileByUrl(rows[r][photoIdx]);
          sheet.deleteRow(r + 1);
          return jsonOut({ status: 'success' });
        }
      }
      return jsonOut({ status: 'error', message: 'Not found' });
    }

    return jsonOut({ status: 'error', message: 'Unsupported action' });
  } catch (err) {
    const msg = err.message || String(err);
    return jsonOut({
      status: 'error',
      driveAuthRequired: msg.indexOf('DRIVE_AUTH_REQUIRED') !== -1 || msg.indexOf('DriveApp') !== -1,
      message: msg
    });
  }
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
