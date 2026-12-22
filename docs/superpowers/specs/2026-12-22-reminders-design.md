# Reminders

**Why:** a note you have to remember to look at is easy to forget. One tap makes it come back on time.

**Goals:** one reminder per note, set from `/remind`, the note's menu or the toolbar. The notification opens the note.
Jalali dates in Persian. On a phone, "Add to calendar" hands a copy to the phone's own calendar.

**Not now:** repeating reminders, several per note, sync between devices, writing into Samsung Reminder (it has no public API).

## Approaches

- **A, chosen:** Yadpad keeps the reminder and the system delivers it, with the calendar as an extra.
- **B:** only hand events to the calendar. Yadpad could not show, change or cancel them.

## How

- `note.remind` holds the time in milliseconds. It is removed when the reminder is handled.
- `ui/remind.js` owns the dates, the picker, the bell and the notice bar. It sends the whole list to the system whenever it changes,
  so the system never holds something the notes do not.
- **Windows:** `ScheduledToastNotification`, which arrives with Yadpad closed. Windows silently drops the scheduled toasts of an app that
  has never shown one, so a hidden toast is shown first. A tap opens `yadpad://note/<id>`. Snooze is the system's own.
- **Android:** `AlarmManager` and a receiver, armed again after a restart or an update. What happened while the page was not
  running (delivered, snoozed, done) is queued for it.
- **macOS and Linux:** a notification while Yadpad is open. Missed ones are shown when it opens.
- Everywhere on a computer the notice bar repeats a due reminder until it is opened or dismissed.

## Review focus

Due while closed, note deleted or restored, a time in the past, clock changes, notifications turned off, titles with `<` or `&`.
