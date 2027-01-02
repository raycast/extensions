import {
  ActionPanel,
  closeMainWindow,
  Icon,
  List,
  getPreferenceValues,
  Action,
  Keyboard,
  Color,
  showHUD,
} from '@raycast/api';
import { showFailureToast } from '@raycast/utils';
import { calendarChoices } from './calendar-selection';
import { formatDate } from './dates';
import { createEvent } from './create-event';
import { useRef } from 'react';
import { useCalendar } from './useCalendar';
import { formatOffsetLabel } from './timezones';
import { formatReminderLabel } from './reminders';

export default function Command() {
  const { isLoading, results, parse, calendarText } = useCalendar();
  const preferences = getPreferenceValues();

  const calendars = String(preferences.calendars).split(',');
  const focusOnComplete = preferences.focus;

  const submitting = useRef(false);
  const savedId = useRef<string>();
  const latestQuery = useRef('');

  return (
    <List
      isLoading={isLoading}
      searchText={calendarText}
      onSearchTextChange={(query) => {
        latestQuery.current = query;
        return parse(query);
      }}
      searchBarPlaceholder="E.g. Movie at 7pm ET on Friday"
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
                        if (submitting.current || savedId.current === item.id) return;
                        submitting.current = true;
                        let complete: boolean;
                        try {
                          complete = await createEvent(item, calendar, focusOnComplete);
                          savedId.current = item.id;
                        } catch (error) {
                          await showFailureToast(error, { title: 'Could not create event' });
                          return;
                        } finally {
                          submitting.current = false;
                        }

                        // Never clear a new draft typed while Calendar was saving the previous one.
                        if (latestQuery.current === calendarText) {
                          latestQuery.current = '';
                          await parse('');
                          if (complete) await closeMainWindow({ clearRootSearch: true });
                        }
                        if (!complete) await showHUD('Event saved. Check reminders and calendar view in Calendar.');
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
