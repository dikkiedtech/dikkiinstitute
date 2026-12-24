/**
 * Dikki Institute — Free Google Sheet Score Logger (Apps Script)
 *
 * HOW TO SET UP (2 minutes, ₹0):
 * 1. Open Google Sheets in venus.wadhawan@gmail.com → Create a blank sheet named "Dikki MCQ Results".
 * 2. Click Extensions → Apps Script.
 * 3. Delete any code there, paste THIS entire file, and click Save.
 * 4. Click Deploy → New deployment → Select type: "Web app".
 *    - Execute as: Me
 *    - Who has access: Anyone
 *    - Click Deploy → Authorize access → Copy the Web App URL.
 * 5. Paste that URL into SHEET_WEBHOOK_URL in dikki-test-portal/src/App.jsx.
 */
function doPost(e) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  if (sheet.getLastRow() === 0) {
    sheet.appendRow([
      "Timestamp",
      "Test ID",
      "Student Name",
      "Roll No",
      "Score",
      "Max Marks",
      "Correct",
      "Wrong",
      "Unanswered"
    ]);
  }
  var data = JSON.parse(e.postData.contents);
  sheet.appendRow([
    data.submittedAt || new Date().toISOString(),
    data.testId || "",
    data.studentName || "",
    data.rollNo || "",
    data.score,
    data.max,
    data.correct,
    data.wrong,
    data.unanswered
  ]);
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}
