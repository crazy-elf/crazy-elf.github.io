/**
 * Copies Google Calendar appointment-schedule bookings into a Google Sheet.
 * Apps Script (V8). Uses only the built-in CalendarApp, SpreadsheetApp,
 * ScriptApp, LockService and Session services. No external requests.
 *
 * Run setup() once, then syncBookings() runs every 15 minutes.
 */

const CONFIG = {
  SPREADSHEET_ID: 'PASTE_SPREADSHEET_ID_HERE', // from the Sheet URL: /spreadsheets/d/<ID>/edit
  SHEET_NAME: 'Bookings',
  EVENT_TITLE_PREFIX: 'Intro call',           // title of your appointment schedule
  LOOKBACK_DAYS: 30,
  LOOKAHEAD_DAYS: 120,
  OWNER_EMAIL: '',                             // your email; leave empty to use the account running the script
  TRIGGER_EVERY_MINUTES: 15,                   // allowed: 1, 5, 10, 15, 30
};

const HEADERS = [
  'Event ID', 'Synced at', 'Date', 'Start', 'End', 'Time zone',
  'Guest name', 'Guest email', 'Title', 'Meet link', 'Status',
];
const COL = HEADERS.reduce((acc, name, i) => { acc[name] = i; return acc; }, {});
const MEET_LINK_RE = /https:\/\/meet\.google\.com\/[a-z0-9-]+/i;

/** Run once: creates the sheet and installs the 15-minute trigger. */
function setup() {
  getSheet_();

  const exists = ScriptApp.getProjectTriggers()
    .some(t => t.getHandlerFunction() === 'syncBookings');
  if (!exists) {
    ScriptApp.newTrigger('syncBookings')
      .timeBased()
      .everyMinutes(CONFIG.TRIGGER_EVERY_MINUTES)
      .create();
  }

  syncBookings();
}

/** Reads bookings from the default calendar and upserts them into the sheet by event ID. */
function syncBookings() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30 * 1000)) {
    console.log('Another sync is still running, skipping this run.');
    return;
  }

  try {
    const sheet = getSheet_();
    const calendar = CalendarApp.getDefaultCalendar();
    const tz = calendar.getTimeZone();
    const owner = (CONFIG.OWNER_EMAIL || Session.getEffectiveUser().getEmail() || '').toLowerCase();
    const now = new Date();
    const windowStart = addDays_(now, -CONFIG.LOOKBACK_DAYS);
    const windowEnd = addDays_(now, CONFIG.LOOKAHEAD_DAYS);

    // Existing rows, indexed by event ID.
    const lastRow = sheet.getLastRow();
    const rows = lastRow > 1
      ? sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues()
      : [];
    const rowIndexById = {};
    rows.forEach((row, i) => { if (row[COL['Event ID']]) rowIndexById[row[COL['Event ID']]] = i; });

    // Bookings currently in the calendar window.
    const seen = {};
    calendar.getEvents(windowStart, windowEnd).forEach(event => {
      if (!event.getTitle().startsWith(CONFIG.EVENT_TITLE_PREFIX)) return;

      const guests = event.getGuestList(false)
        .filter(g => g.getEmail() && g.getEmail().toLowerCase() !== owner);
      if (!guests.length) return;

      const id = event.getId();
      seen[id] = true;

      const declined = guests.every(g => g.getGuestStatus() === CalendarApp.GuestStatus.NO);
      const row = [
        id,
        now,
        Utilities.formatDate(event.getStartTime(), tz, 'yyyy-MM-dd'),
        Utilities.formatDate(event.getStartTime(), tz, 'HH:mm'),
        Utilities.formatDate(event.getEndTime(), tz, 'HH:mm'),
        tz,
        guests.map(g => g.getName() || g.getEmail()).join(', '),
        guests.map(g => g.getEmail()).join(', '),
        event.getTitle(),
        findMeetLink_(event),
        declined ? 'cancelled' : 'booked',
      ];

      if (id in rowIndexById) rows[rowIndexById[id]] = row;
      else {
        rowIndexById[id] = rows.length;
        rows.push(row);
      }
    });

    // Previously synced bookings that disappeared from the window: deleted or cancelled.
    rows.forEach(row => {
      const id = row[COL['Event ID']];
      if (!id || seen[id] || row[COL['Status']] !== 'booked') return;
      if (isGone_(calendar, id, windowStart, windowEnd)) {
        row[COL['Status']] = 'cancelled';
        row[COL['Synced at']] = now;
      }
    });

    if (rows.length) {
      sheet.getRange(2, 1, rows.length, HEADERS.length).setValues(rows);
      sheet.getRange(2, COL['Synced at'] + 1, rows.length, 1).setNumberFormat('yyyy-mm-dd hh:mm');
    }
  } finally {
    lock.releaseLock();
  }
}

/** True if the event was deleted, or still exists inside the window but is no longer returned (cancelled). */
function isGone_(calendar, id, windowStart, windowEnd) {
  let event = null;
  try {
    event = calendar.getEventById(id);
  } catch (e) {
    event = null;
  }
  if (!event) return true;
  const start = event.getStartTime();
  // An event outside the window (e.g. older than LOOKBACK_DAYS) is simply not checked anymore.
  return start >= windowStart && start <= windowEnd;
}

function findMeetLink_(event) {
  const text = [event.getLocation(), event.getDescription()].join(' ');
  const match = text.match(MEET_LINK_RE);
  return match ? match[0] : '';
}

function getSheet_() {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  let sheet = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(CONFIG.SHEET_NAME);

  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
    sheet.setFrozenRows(1);
    // Keep Date / Start / End / Time zone as plain text so Sheets does not re-interpret them.
    sheet.getRange(1, COL['Date'] + 1, sheet.getMaxRows(), 4).setNumberFormat('@');
  }
  return sheet;
}

function addDays_(date, days) {
  const d = new Date(date.getTime());
  d.setDate(d.getDate() + days);
  return d;
}
