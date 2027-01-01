import { TimezoneInfo } from './timezones';

export interface CalendarEvent {
  id: string;
  eventTitle?: string | null;
  startDate: Date;
  endDate: Date;
  isAllDay: boolean;
  validated: boolean;
  location?: string;
  calendarName?: string;
  timezone?: TimezoneInfo | null;
  reminders?: number[];
}
