import { execFile } from 'child_process';
import { promisify } from 'util';
import { CalendarEvent } from './types';

const runScript = promisify(execFile);

// Only static code goes to -e. Calendar and event values arrive as one JSON argument.
const script = `
function run(argv) {
  var input = JSON.parse(argv[0]);
  var calendar = Application("Calendar");
  var target = calendar.calendars.whose({name: input.calendarName})[0];
  var start = new Date(input.start);
  var event = calendar.Event({
    summary: input.title,
    startDate: start,
    endDate: new Date(input.end),
    alldayEvent: input.allDay,
    location: input.location
  });
  target.events.push(event);
  try {
    input.reminders.forEach(function(offset) {
      event.displayAlarms.push(calendar.DisplayAlarm({triggerInterval: offset}));
    });
    calendar.reloadCalendars();
    if (input.focus) calendar.viewCalendar({at: start});
  } catch (error) {
    return "partial";
  }
}
`;

export async function createEvent(item: CalendarEvent, calendarName: string, focus: boolean) {
  const input = JSON.stringify({
    calendarName,
    title: item.eventTitle || 'Untitled event',
    start: item.startDate.getTime(),
    end: item.endDate.getTime(),
    allDay: Boolean(item.isAllDay),
    location: item.location || '',
    reminders: item.reminders || [],
    focus,
  });
  const { stdout } = await runScript('/usr/bin/osascript', ['-l', 'JavaScript', '-e', script, input]);
  return stdout.trim() !== 'partial';
}
