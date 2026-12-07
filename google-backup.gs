/**
 * Sparsh 2027 — Google Drive photos + Google Sheets backup
 *
 * SETUP
 * 1. Go to https://script.google.com → New project. Name it "Sparsh 2027 Backup".
 * 2. Paste this entire file, replacing the stub code.
 * 3. Keep BACKUP_KEY in sync with backup.js.
 * 4. Deploy → New deployment → Type: Web app
 *      Execute as: Me
 *      Who has access: Anyone
 * 5. Copy the web-app URL into GOOGLE_SCRIPT_URL in backup.js.
 *
 * First request creates:
 *   - Spreadsheet "Sparsh 2027 Backup" (Registrations + Suggestions tabs)
 *   - Drive folder "Sparsh 2027 Photos"
 * Both live in the Google account that owns this script.
 */

var BACKUP_KEY = 'sparsh2027-backup';
// Last day a saved response can be changed, inclusive, in Asia/Kolkata.
var EDIT_DEADLINE = '2026-12-26';

function doGet() {
  var url = getSpreadsheet_().getUrl();
  var html = '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Sparsh 2027 Backup</title></head>'
    + '<body style="font-family:Arial,sans-serif;padding:24px;">'
    + '<h1>Sparsh 2027 Backup</h1>'
    + '<p><a href="' + url + '">Open the Google Sheet</a></p>'
    + '<p>' + url + '</p>'
    + '</body></html>';
  return HtmlService.createHtmlOutput(html);
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return json_({ ok: false, error: 'empty' });
    }
    var payload = JSON.parse(e.postData.contents);
    if (!payload || payload.key !== BACKUP_KEY) {
      return json_({ ok: false, error: 'unauthorized' });
    }

    if (payload.type === 'suggestion') {
      return json_(upsertSuggestion_(payload.suggestion || {}));
    }
    if (payload.type === 'registration') {
      return json_(upsertRegistration_(payload.record || {}));
    }
    if (payload.type === 'lookup') {
      return json_(lookupRegistration_(payload.phone, payload.registrationCode));
    }
    if (payload.type === 'count') {
      return json_(countRegistrations_());
    }
    if (payload.type === 'batch') {
      var records = payload.records || [];
      var suggestions = payload.suggestions || [];
      var i;
      for (i = 0; i < records.length; i++) upsertRegistration_(records[i]);
      for (i = 0; i < suggestions.length; i++) upsertSuggestion_(suggestions[i]);
      return json_({ ok: true, count: records.length + suggestions.length });
    }
    return json_({ ok: false, error: 'unknown_type' });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

function json_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getProps_() {
  return PropertiesService.getScriptProperties();
}

function getSpreadsheet_() {
  var props = getProps_();
  var id = props.getProperty('SHEET_ID');
  var ss;
  if (id) {
    try {
      ss = SpreadsheetApp.openById(id);
    } catch (e) {
      ss = null;
    }
  }
  if (!ss) {
    ss = SpreadsheetApp.create('Sparsh 2027 Backup');
    props.setProperty('SHEET_ID', ss.getId());
  }
  ensureSheet_(ss, 'Registrations', REG_HEADERS);
  ensureSheet_(ss, 'Suggestions', SUG_HEADERS);
  return ss;
}

var REG_HEADERS = [
  'id',
  'registrationCode',
  'firstName',
  'lastName',
  'phone',
  'email',
  'city',
  'organization',
  'designation',
  'foodPreference',
  'additionalMembers',
  'guests',
  'childrenCount',
  'children',
  'totalAttendees',
  'specialRequirements',
  'createdAt',
  'checkedIn',
  'checkedInAt',
  'photoUrl',
  'photoFileId',
  'backedUpAt',
  'withSpouse',
  'children0to3',
  'children4to8',
  'children9to15',
  'children16plus',
  'chapterName',
  'attending',
  'companion',
  'address'
];

var SUG_HEADERS = ['id', 'name', 'text', 'createdAt', 'backedUpAt'];

function ensureSheet_(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  var first = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
  var empty = !first.join('');
  if (empty) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  } else {
    var i;
    for (i = 0; i < headers.length; i++) {
      if (!first[i]) sheet.getRange(1, i + 1).setValue(headers[i]);
    }
  }
  return sheet;
}

function ageCount_(record, id) {
  if (!record || !record.childrenByAge) return 0;
  var n = Number(record.childrenByAge[id] || 0);
  return isNaN(n) ? 0 : n;
}

function getPhotoFolder_() {
  var props = getProps_();
  var id = props.getProperty('FOLDER_ID');
  if (id) {
    try {
      return DriveApp.getFolderById(id);
    } catch (e) {
      /* recreate below */
    }
  }
  var folder = DriveApp.createFolder('Sparsh 2027 Photos');
  props.setProperty('FOLDER_ID', folder.getId());
  return folder;
}

function editsOpen_() {
  var today = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd');
  return today <= EDIT_DEADLINE;
}

function phoneDigits_(value) {
  var d = String(value == null ? '' : value).replace(/\D/g, '');
  if (d.length > 10 && d.substring(0, 2) === '91') d = d.substring(2);
  if (d.length === 11 && d.charAt(0) === '0') d = d.substring(1);
  if (d.length > 10) d = d.substring(d.length - 10);
  return d;
}

function findRow_(sheet, columnIndex, value) {
  if (value == null || value === '') return 0;
  var last = sheet.getLastRow();
  if (last < 2) return 0;
  var values = sheet.getRange(2, columnIndex, last - 1, 1).getValues();
  var target = String(value);
  var targetDigits = columnIndex === 5 ? phoneDigits_(value) : '';
  var i;
  for (i = 0; i < values.length; i++) {
    var cell = values[i][0];
    if (columnIndex === 2 && String(cell).toUpperCase() === target.toUpperCase()) return i + 2;
    if (String(cell) === target) return i + 2;
    if (targetDigits && phoneDigits_(cell) === targetDigits) return i + 2;
  }
  return 0;
}

function savePhoto_(dataUrl, filename) {
  if (!dataUrl || dataUrl.indexOf('http') === 0) return null;
  var comma = dataUrl.indexOf(',');
  var b64 = comma >= 0 ? dataUrl.substring(comma + 1) : dataUrl;
  var mime = 'image/jpeg';
  var match = /^data:([^;]+);base64,/.exec(dataUrl);
  if (match) mime = match[1];
  var bytes = Utilities.base64Decode(b64);
  var blob = Utilities.newBlob(bytes, mime, filename);
  var file = getPhotoFolder_().createFile(blob);
  return { id: file.getId(), url: file.getUrl() };
}

function jsonCell_(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

function upsertRegistration_(record) {
  if (!record || !record.id) return { ok: false, error: 'invalid_record' };
  record.phone = phoneDigits_(record.phone);
  var sheet = getSpreadsheet_().getSheetByName('Registrations');
  var phoneRow = record.phone ? findRow_(sheet, 5, record.phone) : 0;
  var codeRow = findRow_(sheet, 2, record.registrationCode);
  var existing = codeRow || phoneRow;
  if (existing && !editsOpen_()) {
    return { ok: false, error: 'edits_closed' };
  }
  if (phoneRow && codeRow && phoneRow !== codeRow) {
    return { ok: false, error: 'duplicate' };
  }
  if (phoneRow && !codeRow) {
    return { ok: false, error: 'duplicate' };
  }

  var photo = null;
  if (record.photo && String(record.photo).indexOf('data:') === 0) {
    var safeName = String(record.registrationCode || record.id).replace(/[^\w\-]+/g, '_');
    photo = savePhoto_(record.photo, 'Sparsh2027-' + safeName + '.jpg');
  }

  var row = [
    record.id || '',
    record.registrationCode || '',
    record.firstName || '',
    record.lastName || '',
    record.phone || '',
    record.email || '',
    record.city || '',
    record.organization || '',
    record.designation || '',
    record.foodPreference || '',
    record.withSpouse ? 1 : record.additionalMembers == null ? '' : record.additionalMembers,
    jsonCell_(record.guests),
    record.childrenCount == null ? '' : record.childrenCount,
    jsonCell_(record.children),
    record.totalAttendees == null ? '' : record.totalAttendees,
    record.specialRequirements || '',
    record.createdAt || '',
    record.checkedIn ? 'TRUE' : 'FALSE',
    record.checkedInAt || '',
    photo ? photo.url : '',
    photo ? photo.id : '',
    new Date().toISOString(),
    record.withSpouse ? 'Yes' : record.withSpouse === false ? 'No' : '',
    ageCount_(record, '0-3'),
    ageCount_(record, '4-8'),
    ageCount_(record, '9-15'),
    ageCount_(record, '16+'),
    record.chapterName || '',
    record.attending === false ? 'No' : record.attending === true ? 'Yes' : '',
    record.companion || '',
    record.address || ''
  ];

  if (existing) {
    var prevRow = sheet.getRange(existing, 1, 1, REG_HEADERS.length).getValues()[0];
    if (!photo) {
      row[19] = prevRow[19] || '';
      row[20] = prevRow[20] || '';
    }
    if (prevRow[16]) row[16] = prevRow[16];
    row[17] = prevRow[17];
    row[18] = prevRow[18];
    sheet.getRange(existing, 1, 1, REG_HEADERS.length).setValues([row]);
  } else {
    sheet.appendRow(row);
  }

  return {
    ok: true,
    photoUrl: photo ? photo.url : '',
    spreadsheetUrl: getSpreadsheet_().getUrl()
  };
}

function upsertSuggestion_(suggestion) {
  if (!suggestion || !suggestion.id || !suggestion.text) {
    return { ok: false, error: 'invalid_suggestion' };
  }
  var sheet = getSpreadsheet_().getSheetByName('Suggestions');
  var existing = findRow_(sheet, 1, suggestion.id);
  var row = [
    suggestion.id,
    suggestion.name || '',
    suggestion.text || '',
    suggestion.createdAt || '',
    new Date().toISOString()
  ];
  if (existing) {
    sheet.getRange(existing, 1, 1, SUG_HEADERS.length).setValues([row]);
  } else {
    sheet.appendRow(row);
  }
  return { ok: true };
}

function parseJsonCell_(value) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch (err) {
    return null;
  }
}

function cellText_(value) {
  if (value == null || value === '') return '';
  if (Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value.getTime())) {
    return value.toISOString();
  }
  return String(value);
}

function photoDataUrl_(fileId) {
  if (!fileId) return '';
  try {
    var blob = DriveApp.getFileById(String(fileId)).getBlob();
    var bytes = blob.getBytes();
    if (!bytes || bytes.length > 1500000) return '';
    return 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(bytes);
  } catch (err) {
    return '';
  }
}

function rowToRecord_(values) {
  var children = parseJsonCell_(values[13]);
  if (!children || !children.length) children = [];
  return {
    id: cellText_(values[0]),
    registrationCode: cellText_(values[1]),
    firstName: cellText_(values[2]),
    lastName: cellText_(values[3]),
    phone: phoneDigits_(values[4]),
    email: cellText_(values[5]),
    organization: cellText_(values[7]),
    foodPreference: cellText_(values[9]),
    guests: parseJsonCell_(values[11]) || [],
    childrenCount: values[12] === '' || values[12] == null ? 0 : Number(values[12]) || 0,
    children: children,
    totalAttendees: values[14] === '' || values[14] == null ? 0 : Number(values[14]) || 0,
    specialRequirements: cellText_(values[15]),
    createdAt: cellText_(values[16]),
    checkedIn: values[17] === true || String(values[17]).toUpperCase() === 'TRUE',
    checkedInAt: cellText_(values[18]) || null,
    photo: photoDataUrl_(values[20]),
    chapterName: cellText_(values[27]),
    attending: String(values[28] || '') !== 'No',
    companion: cellText_(values[29]),
    address: cellText_(values[30])
  };
}

function lookupRegistration_(phone, code) {
  if (!editsOpen_()) return { ok: false, error: 'edits_closed' };
  phone = phoneDigits_(phone);
  code = String(code || '').trim().toUpperCase();
  if (!phone && !code) return { ok: false, error: 'not_found' };
  var sheet = getSpreadsheet_().getSheetByName('Registrations');
  var codeRow = code ? findRow_(sheet, 2, code) : 0;
  var phoneRow = phone ? findRow_(sheet, 5, phone) : 0;
  if (codeRow && phoneRow && codeRow !== phoneRow) return { ok: false, error: 'not_found' };
  var row = codeRow || phoneRow;
  if (!row) return { ok: false, error: 'not_found' };
  var values = sheet.getRange(row, 1, 1, REG_HEADERS.length).getValues()[0];
  return { ok: true, record: rowToRecord_(values) };
}

function countRegistrations_() {
  var sheet = getSpreadsheet_().getSheetByName('Registrations');
  var last = sheet.getLastRow();
  if (last < 2) return { ok: true, count: 0, people: 0, families: 0 };
  var rows = sheet.getRange(2, 1, last - 1, 29).getValues();
  var families = 0;
  var people = 0;
  var i;
  for (i = 0; i < rows.length; i++) {
    if (!String(rows[i][0] || '').trim()) continue;
    if (String(rows[i][28] || '') === 'No') continue;
    families += 1;
    var party = Number(rows[i][14]);
    if (!party || party < 1) party = 1;
    people += party;
  }
  return { ok: true, count: people, people: people, families: families };
}
