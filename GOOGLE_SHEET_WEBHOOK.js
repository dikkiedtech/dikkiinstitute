/**
 * Dikki Institute — Full Diagnostic Google Sheet Logger & Coaching Hub Sync API (Apps Script)
 *
 * HOW TO SET UP (2 minutes, ₹0):
 * 1. Open Google Sheets in venus.wadhawan@gmail.com -> Create a blank sheet named "Dikki MCQ Results".
 * 2. Click Extensions -> Apps Script.
 * 3. Delete any code there, paste THIS entire file, and click Save.
 * 4. Click Deploy -> New deployment -> Select type: "Web app".
 *    - Execute as: Me
 *    - Who has access: Anyone
 *    - Click Deploy -> Authorize access -> Copy the Web App URL.
 * 5. Paste that URL into:
 *    - SHEET_WEBHOOK_URL in dikki-test-portal/src/App.jsx
 *    - AND inside Dikki Coaching Hub -> Content Library -> Online MCQ Links -> "Sync Results"
 *
 * Tabs created automatically:
 * - "Responses": 1 summary row per student attempt (score, %, accuracy, weak topics, JSON payload)
 * - "Mistakes":  exact question-by-question wrong & skipped items for teacher evaluation
 *
 * Also exposes doGet() so Dikki Coaching Hub pulls every attempt & feeds weak topics into Weekly Plans!
 */

function getOrCreateSheet(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
  }
  return sheet;
}

function doPost(e) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var responses = getOrCreateSheet(ss, 'Responses', [
    'Timestamp',
    'Test ID',
    'Test Title',
    'Subject',
    'Class',
    'Student Name',
    'Roll No',
    'Score',
    'Max Marks',
    'Percentage %',
    'Accuracy %',
    'Correct',
    'Wrong',
    'Skipped',
    'Time (sec)',
    'Strong Topics',
    'Weak Topics',
    'Report JSON'
  ]);
  var mistakes = getOrCreateSheet(ss, 'Mistakes', [
    'Timestamp',
    'Test ID',
    'Class',
    'Student Name',
    'Roll No',
    'Q#',
    'Status',
    'Topic',
    'Tag',
    'Chosen',
    'Correct'
  ]);

  var data = JSON.parse(e.postData.contents || '{}');
  var ts = data.submittedAt || new Date().toISOString();
  var topics = Array.isArray(data.topicStats) ? data.topicStats : [];
  var strongTopics = topics
    .filter(function(t) { return t.accuracy >= 75; })
    .map(function(t) { return t.topic + ' (' + t.accuracy + '%)'; })
    .join(', ');
  var weakTopics = topics
    .filter(function(t) { return t.accuracy < 60 && (t.wrong > 0 || t.skipped > 0); })
    .map(function(t) { return t.topic + ' (' + t.accuracy + '%)'; })
    .join(', ');

  responses.appendRow([
    ts,
    data.testId || '',
    data.testTitle || '',
    data.subject || '',
    data.studentClass || '',
    data.studentName || '',
    data.rollNo || 'Not assigned',
    data.score,
    data.max,
    data.percentage,
    data.accuracy,
    data.correct,
    data.wrong,
    data.unanswered,
    data.timeTakenSeconds || 0,
    strongTopics,
    weakTopics,
    JSON.stringify(data)
  ]);

  var wrongList = Array.isArray(data.wrongQuestions) ? data.wrongQuestions : [];
  wrongList.forEach(function(q) {
    mistakes.appendRow([
      ts, data.testId || '', data.studentClass || '', data.studentName || '',
      data.rollNo || 'Not assigned', q.id, 'WRONG', q.topic || '', q.pyqTag || '', q.chosen || '', q.correct || ''
    ]);
  });

  var skippedList = Array.isArray(data.unattemptedQuestions) ? data.unattemptedQuestions : [];
  skippedList.forEach(function(q) {
    mistakes.appendRow([
      ts, data.testId || '', data.studentClass || '', data.studentName || '',
      data.rollNo || 'Not assigned', q.id, 'SKIPPED', q.topic || '', q.pyqTag || '', '-', q.correct || ''
    ]);
  });

  return ContentService
    .createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName('Responses');
  if (!sheet || sheet.getLastRow() < 2) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: true, reports: [] }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  var values = sheet.getDataRange().getValues();
  var headers = values[0];
  var jsonIdx = headers.indexOf('Report JSON');
  var reports = [];
  for (var i = 1; i < values.length; i++) {
    var raw = jsonIdx >= 0 ? values[i][jsonIdx] : '';
    if (!raw) continue;
    try {
      reports.push(JSON.parse(raw));
    } catch (err) {
      // skip malformed row
    }
  }
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, count: reports.length, reports: reports }))
    .setMimeType(ContentService.MimeType.JSON);
}
