import { showToast, Toast } from '@raycast/api';
import { useState } from 'react';
import { nanoid } from 'nanoid';
import { CalendarEvent } from './types';
import { getEndDate, getStartDate, preprocessQuery } from './dates';
import { adjustDateForTimezone, extractTimezone } from './timezones';
import { extractCalendar } from './calendar-selection';
import { extractReminders } from './reminders';
import osascript from 'osascript-tag';
import Sherlock from 'sherlockjs';

export const executeJxa = async (script: string) => {
  try {
    const result = await osascript.jxa({ parse: true })`${script}`;
    return result;
  } catch (err: unknown) {
    if (typeof err === 'string') {
      const message = err.replace('execution error: Error: ', '');
      console.log(err);
      showToast({
        style: Toast.Style.Failure,
        title: 'Something went wrong',
        message: message,
      });
    }
  }
};

export function useCalendar() {
  const [isLoading, setIsLoading] = useState(false);
  const [results, setResults] = useState<CalendarEvent[]>([]);
  const [calendarText, setCalendarText] = useState('');

  async function parse(query: string) {
    try {
      setIsLoading(true);
      setCalendarText(query);

      if (query.length === 0) {
        setResults([]);
      } else {
        const selection = extractCalendar(query);
        query = selection.query;
        let location = '';
        try {
          const match = query.match(/@(?:\(([^)]+)\)|([^@\s]+))/);
          location = match?.[1] || match?.[2] || '';
        } catch (error) {
          location = '';
        }
        query = query.replace(/@(?:\(([^)]+)\)|([^@\s]+))/, '');

        const { query: queryWithoutTz, timezone } = extractTimezone(query);
        const { query: queryWithoutReminders, reminders } = extractReminders(queryWithoutTz);

        const preprocessedQuery = preprocessQuery(queryWithoutReminders);

        const parsedEvent = Sherlock.parse(preprocessedQuery);

        const event: CalendarEvent = {
          ...parsedEvent,
          calendarName: selection.calendarName,
          location: location,
          id: nanoid(),
          timezone: timezone,
          reminders: reminders.length > 0 ? reminders : undefined,
        };

        if (!event.startDate) {
          event.startDate = getStartDate();
        }

        if (timezone) {
          event.startDate = adjustDateForTimezone(event.startDate, timezone);
          if (event.endDate) event.endDate = adjustDateForTimezone(event.endDate, timezone);
        }

        if (!event.endDate) {
          event.endDate = getEndDate(event.startDate);
        }

        setResults([event]);
      }
    } catch (error) {
      setResults([]);
      console.error('error', error);
      showToast({
        style: Toast.Style.Failure,
        title: 'Could not parse event',
        message: String(error),
      });
    } finally {
      setIsLoading(false);
    }
  }

  return {
    isLoading,
    results,
    calendarText,
    parse,
  };
}
