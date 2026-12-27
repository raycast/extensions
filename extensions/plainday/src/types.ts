export interface CalendarItem {
  id: string;
  title: string;
  source: string;
  /** #RRGGBB calendar color, when the helper reports one. */
  color?: string;
  /** False for subscribed and other read-only calendars. */
  writable?: boolean;
  /** Calendar.app's default calendar for new events. */
  isDefault?: boolean;
  /** EventKit source (account) identifier. */
  sourceId?: string;
  /** CalDAV collection path; `/caldav/v2/<id>/events/` for Google calendars, "" otherwise. */
  caldavPath?: string;
}
