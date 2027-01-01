import {
  ActionPanel,
  closeMainWindow,
  Icon,
  List,
  getPreferenceValues,
  Action,
  Keyboard,
  Color,
  showToast,
  Toast,
} from '@raycast/api';
import { calendarChoices } from './calendar-selection';
import { formatDate } from './dates';
import { createEvent } from './create-event';
import { useRef } from 'react';
import { useCalendar } from './useCalendar';
import { formatOffsetLabel } from './timezones';
import { formatReminderLabel } from './reminders';

export default function Command() {
  const { isLoading, results, parse } = useCalendar();
  const preferences = getPreferenceValues();

  const calendars = String(preferences.calendars).split(',');
  const focusOnComplete = preferences.focus;

  const submitting = useRef(false);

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
                        if (submitting.current) return;
                        submitting.current = true;
                        try {
                          const complete = await createEvent(item, calendar, focusOnComplete);
                          if (!complete)
                            await showToast(
                              Toast.Style.Failure,
                              'Event created',
                              'Check reminders and calendar view in Calendar.',
                            );
                        } catch {
                          submitting.current = false;
                          await showToast(
                            Toast.Style.Failure,
                            'Could not create event',
                            'Check your calendar name and Calendar permissions.',
                          );
                          return;
                        }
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
