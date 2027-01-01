import { ActionPanel, closeMainWindow, Icon, List, getPreferenceValues, Action, Keyboard, Color } from '@raycast/api';
import { calendarChoices } from './calendar-selection';
import { formatDate } from './dates';
import { CalendarEvent } from './types';
import { executeJxa, useCalendar } from './useCalendar';
import { formatOffsetLabel } from './timezones';
import { formatReminderLabel } from './reminders';

export default function Command() {
  const { isLoading, results, parse } = useCalendar();
  const preferences = getPreferenceValues();

  const calendars = String(preferences.calendars).split(',');
  const focusOnComplete = preferences.focus;

  const createEvent = async (item: CalendarEvent, calendarName: string) => {
    let script = `
      var app = Application.currentApplication()
      app.includeStandardAdditions = true
      var Calendar = Application("Calendar")
      var date = new Date(${item.startDate.getTime()})
    `;

    if (focusOnComplete) {
      script += `Calendar.viewCalendar({at: date})`;
    }

    const alarmsScript =
      item.reminders && item.reminders.length > 0
        ? item.reminders
            .map(
              (offset) => `
      var alarm = Calendar.DisplayAlarm({ triggerInterval: ${offset} })
      event.displayAlarms.push(alarm)
    `,
            )
            .join('\n')
        : '';

    executeJxa(`
      var app = Application.currentApplication()
      app.includeStandardAdditions = true
      var Calendar = Application("Calendar")
      
      var eventStart = new Date(${item.startDate.getTime()})
      var eventEnd = new Date(${item.endDate.getTime()})
      
      var projectCalendars = Calendar.calendars.whose({name: ${JSON.stringify(calendarName)}})
      var projectCalendar = projectCalendars[0]
      var event = Calendar.Event({
        summary: ${JSON.stringify(item.eventTitle || 'Untitled event')},
        startDate: eventStart, 
        endDate: eventEnd, 
        alldayEvent: ${item.isAllDay},
        location: ${JSON.stringify(item.location || '')},
      })
      projectCalendar.events.push(event)
      ${alarmsScript}
      Calendar.reloadCalendars()
    `);

    executeJxa(script);
  };

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={parse}
      searchBarPlaceholder="E.g. Movie at 7pm ET on Friday"
      throttle
    >
      <List.Section title="Your quick event">
        {results.map((item) => {
          const choices = calendarChoices(calendars, item.calendarName);
          if (!choices.length) {
            return (
              <List.Item
                key={item.id}
                icon={Icon.ExclamationMark}
                title="Check Calendar Name"
                subtitle="Specify a unique calendar from Your calendars in preferences"
              />
            );
          }
          return (
            <List.Item
              key={item.id}
              title={item.eventTitle || 'Untitled event'}
              subtitle={formatDate(item) || 'No date'}
              icon={Icon.Calendar}
              accessories={[
                ...(item.calendarName ? [{ text: choices[0].name, icon: Icon.Calendar }] : []),
                ...(item.reminders && item.reminders.length > 0
                  ? item.reminders.map((offset) => ({
                      tag: { value: formatReminderLabel(offset), color: Color.Yellow },
                      icon: Icon.Bell,
                    }))
                  : []),
                ...(item.timezone
                  ? [
                      {
                        tag: { value: formatOffsetLabel(item.timezone), color: Color.Blue },
                      },
                    ]
                  : []),
              ]}
              actions={
                <ActionPanel title="Add to a different calendar">
                  {choices.map(({ name: calendar, index }) => (
                    <Action
                      key={index}
                      title={`Add to '${calendar}' Calendar`}
                      onAction={async () => {
                        await createEvent(item, calendar);
                        await closeMainWindow({ clearRootSearch: true });
                      }}
                      icon={{ source: Icon.Calendar }}
                      shortcut={
                        index < 9
                          ? { modifiers: ['cmd'], key: (index + 1).toString() as Keyboard.KeyEquivalent }
                          : undefined
                      }
                    />
                  ))}
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
