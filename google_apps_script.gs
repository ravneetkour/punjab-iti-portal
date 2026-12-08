/**
 * Google Apps Script — Shared Database Backend for GitHub Pages Deployment
 * 1. Create a Google Sheet -> Extensions -> Apps Script
 * 2. Paste this code -> Deploy -> New deployment -> Web app -> Execute as: Me, Who has access: Anyone
 * 3. Copy the Web App URL and paste it into Admin Settings -> Shared Cloud API URL (or DEFAULT_CLOUD_API_URL in script.js)
 */

const SHEET_NAME = 'Students';
const HEADERS = [
  'id', 'timestamp', 'state', 'district', 'itiCode', 'itiName', 'itiType',
  'tradeCode', 'tradeName', 'tradeSector', 'session', 'name', 'fatherName',
  'motherName', 'dob', 'gender', 'category', 'aadhaar', 'prnNo', 'apaarNo',
  'areaType', 'careerGoal', 'mobile', 'email', 'address', 'pinCode'
];

function getSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(HEADERS);
  }
  return sheet;
}

function doGet(e) {
  const sheet = getSheet();
  const rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return jsonOut([]);
  const headers = rows[0];
  const data = rows.slice(1).map(row => {
    const obj = {};
    headers.forEach((h, i) => { obj[h] = row[i]; });
    return obj;
  }).reverse();
  return jsonOut(data);
}

function doPost(e) {
  const body = JSON.parse(e.postData.contents || '{}');
  const action = body.action || 'create';
  const sheet = getSheet();

  if (action === 'create') {
    const id = 'ITI-PB-' + Math.floor(100000 + Math.random() * 900000);
    const ts = new Date().toISOString();
    const record = { id, timestamp: ts, state: 'PUNJAB', ...body };
    sheet.appendRow(HEADERS.map(h => record[h] || ''));
    return jsonOut({ status: 'success', id, student: record });
  }

  const rows = sheet.getDataRange().getValues();
  const idIdx = HEADERS.indexOf('id');

  if (action === 'update' && body.id) {
    for (let r = 1; r < rows.length; r++) {
      if (String(rows[r][idIdx]) === String(body.id)) {
        HEADERS.forEach((h, c) => {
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
