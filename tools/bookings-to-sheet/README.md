# Bookings to Google Sheets

A Google Apps Script that copies bookings from a Google Calendar appointment schedule into a Google Sheet. It runs in your own Google account every 15 minutes. It needs no server and no API keys.

## Setup

1. **Create the Sheet.** Open [sheets.new](https://sheets.new) and give it a name, for example `Bookings log`. Copy its ID from the URL: `https://docs.google.com/spreadsheets/d/<THIS_PART>/edit`.
2. **Open Apps Script.** In the Sheet, go to **Extensions > Apps Script**.
3. **Paste the code.** Replace everything in `Code.gs` with the contents of [`Code.gs`](Code.gs) from this folder. Save with `Cmd+S` / `Ctrl+S`.
4. **Fill in `CONFIG`** at the top of the file:
   - `SPREADSHEET_ID`: the ID from step 1.
   - `EVENT_TITLE_PREFIX`: the start of the title that bookings get in your calendar. Usually this is the appointment schedule title, for example `Intro call`. Open a booked event in Google Calendar to check.
   - `OWNER_EMAIL`: your email. You can leave it empty, and the script then uses the account that runs it.
   - `LOOKBACK_DAYS` and `LOOKAHEAD_DAYS`: how far back and ahead to look for bookings.
5. **Run `setup()` once.** Select `setup` in the function dropdown and click **Run**.
6. **Approve permissions.** Google asks for access to your Calendar and Sheets. Because the script is your own and unverified, click **Advanced > Go to ... (unsafe)**, then **Allow**.

`setup()` creates the `Bookings` sheet with a header row, installs a trigger that runs `syncBookings()` every 15 minutes, and runs the first sync. Running `setup()` again does not add a second trigger.

## Test it

1. Open your booking page in a private browser window and book a slot with another email address.
2. In Apps Script, run `syncBookings` manually. You can also wait up to 15 minutes for the trigger.
3. A new row with status `booked` appears in the Sheet.
4. Cancel the booking from the guest's invitation email, then run `syncBookings` again. The row's status changes to `cancelled`.

## Notes

- Rows are matched by event ID, so repeated runs do not create duplicates. A rescheduled booking updates its existing row.
- The `Meet link` column is filled only when the link appears in the event's location or description. The built-in Calendar service does not expose conference data directly.
- To stop syncing, open **Triggers** (the clock icon) in Apps Script and delete the `syncBookings` trigger.
