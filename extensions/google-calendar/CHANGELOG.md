# Google Calendar Changelog

## [Organizer in the Guest List] - {PR_MERGE_DATE}

- **Create Event**: When you invite guests, you are now listed as a guest too and marked as going, the same as in Google Calendar. The AI tools for creating and editing events do this as well.

## [Search Event Details] - 2026-12-23

- In **List Events**, find meetings by attendee name, email address, domain, or text in the event description.

## [RSVP Notes] - 2026-12-19

- **List Events**: Add **Respond with a Note** under Change Response Status (⌘⌥N / Ctrl+Alt+N). One-tap Yes, Maybe, and No still work and keep an existing note. Notes are stored on your attendee as a comment and follow the Send Invitations preference.

## [All Calendars in List Events] - 2026-12-10

- Add an **All Calendars** option to the List Events calendar dropdown that shows upcoming events from every visible calendar in one list, sorted by start time. Each event shows a dot in its calendar's color, and its actions (response, delete) apply to that calendar.

## [Event Creation and Reliability] - 2026-11-26

- **Conferencing**: Added an empty state when no custom providers are saved
- **Create Event**: Added shortcut guidance that matches the current platform
- **Contact Search**: Results remain available when one Google contacts source fails
- **Conferencing**: Editing a provider's name or link now updates it in place instead of creating a duplicate
- **Create Event**: Opening the form with cached calendar data no longer triggers a React state-update warning
- **Event Responses**: RSVP actions are now available only for active invitations and event types that support responses
- **List Events**: Cached events and calendars no longer trigger a React state-update warning while the list mounts
- **Suggested Times**: Available slots align with work hours in the selected time zone
- **Icons**: Updated Google Calendar and Google Meet icons to the new gradient refresh icons
- **Actions**: Change Response Status now uses `⌘`/`Ctrl` `⇧` `R` and the new Refresh action uses `⌘`/`Ctrl` `R`

## [Improve README] - 2026-11-26

- Rewrite the README to explain what each command does.

## [Fix Google API Requests] - 2026-11-26

- Fix a crash when searching contacts or making Google Calendar requests in Raycast.

## [Contact and Event Mentions in AI Chat] - 2026-11-03

- Add a **Contacts** mention search to find people in your Google Contacts and Other contacts by name or email. Without a query it lists your recently changed contacts. Type a full email address to mention someone who is not in your contacts.
- Read the selected person's current name and email addresses when sending a mention, so AI can invite them or check their availability without searching first.
- Add an **Events** mention search to find events across your visible calendars by title, description, location, or attendee. Without a query it lists today's and the coming week's events. Searches cover the past 90 days and the coming year, upcoming events first, and a recurring meeting shows only its next and most recent occurrence.
- Read the selected event's current details when sending a mention, including time, attendees, location, conferencing, and description, so AI can work with it without searching first.
- Search saved contacts and Other contacts in parallel, so contact search answers faster.

## [Simplify OAuth Client Selection] - 2026-10-02

- Simplify OAuth client selection to match the redirect schemes used by current Raycast versions.

## [Plan My Week Skill] - 2026-09-24

- Update to Raycast API 2.5.0 for public bundled-skill support.
- Add a skill for reviewing the week, finding meeting and focus-time slots, and booking requested events with availability checks.

## [Hide contact birthdays from List Events by default] - 2026-09-19

- Exclude Google `birthday` events from List Events on the primary calendar so contact birthdays no longer flood the upcoming schedule
- Add an opt-in "Show birthdays" preference on List Events for users who want them included
- Still show birthdays when the dedicated Contacts birthdays calendar is selected
- Add a Birthdays option in the List Events calendar picker that shows contact birthdays without mixing them into the primary schedule
- Keep Birthdays selected in the List Events picker when launched from the Contacts birthdays calendar

## [Fix event list month sorting and multi-year grouping] - 2026-09-03

- Fix chronological sorting of month sections in List Events so months are no longer sorted alphabetically.
- Include the year in month section titles for future years so recurring events in different years are not merged together.
- Parse all-day event dates at local midnight so events are not shifted to the previous day in timezones behind UTC.

## [Fix AI contact search caching] - 2026-08-27

- Key AI contact-search results by query and retry empty results so the tool matches the regular Search Contacts command.

## [Create All-Day Events] - 2026-08-14

- Add all-day event creation to Create Event and Create Quick Event, including natural-language date-only phrases and “all day”
- Create all-day events using Google Calendar's date fields and correct exclusive end-date semantics

## [Show Event Location in List Events] - 2026-08-06

- Add an opt-in "Show location" preference to the List Events command that shows the event's location as an accessory, with the full location in the tooltip

## [Expand AI Calendar API Support] - 2026-07-20

- Expand the AI extension to support rich event creation and editing, including all-day and recurring events, attendees, reminders, visibility, availability, conferencing, attachments, special event types, imports, and recurring instances
- Add AI tools for event details, invitation responses, suggested meeting times, event moves, quick add, custom event labels, calendar management, calendar-list preferences, sharing rules, settings, and live color palettes
- Support Google Calendar's custom event labels and colors with `eventLabelId` and `eventLabelVersion=1` while retaining legacy `colorId` compatibility
- Use safe partial event updates to preserve fields the user did not change, and return consistent rich event data from event tools
- Upgrade `@googleapis/calendar` to v15 and add unit tests plus expanded AI eval coverage for the new workflows

## [Revert Narrow OAuth Scope] - 2026-07-15

- Revert [#28925](https://github.com/raycast/extensions/pull/28925) and restore the broad `calendar` OAuth scope to avoid forcing re-authentication for existing users

## [Narrow OAuth Scope] - 2026-07-08

- Narrow OAuth scope from `calendar` (full read/write) to `calendar.events` + `calendar.calendarlist.readonly` + `calendar.freebusy` for least-privilege access
- Derive conference solution types from the calendar list instead of a separate `calendars.get` call
- Remove unused `getAutoAddHangouts` dead code

## [1.4.4] - 2026-06-26

- Add a `color` parameter to the `create-event` and `edit-event` AI tools so events can be created and recolored with a specific Google Calendar color (named color, `colorId` 1–11, or a hex code that snaps to the nearest supported event color)

## [1.4.3] - 2026-05-12

- Fix Google OAuth authentication by using Raycast's built-in Google OAuth flow ([#26572](https://github.com/raycast/extensions/issues/26572))
- Fix Google Meet link creation by generating unique conference request IDs ([#27788](https://github.com/raycast/extensions/issues/27788#issuecomment-4419054403))
- Fix event duration parsing for shorthand values like `1h`, `30m`, and plain minute values ([#27788](https://github.com/raycast/extensions/issues/27788#issuecomment-4419054403))
- Validate attendee email input when creating, editing, and checking availability for events
- Fix "Next Week" event grouping to use the next calendar week ([#25595](https://github.com/raycast/extensions/issues/25595))

## [1.4.2] - 2026-04-09

- Fix timezone offset calculation for half-hour timezones (e.g. IST +05:30) that caused events to be scheduled one hour off

## [1.4.1] - 2026-02-13

- Add new command: create-quick-event – create Google Calendar events using a rule-based natural language parser (no AI setup required)

## [1.4.0] - 2026-01-28

- Added options to set default calendar, attendees, description, event duration, and send invitations

## [1.3.1] - 2025-11-25

- Allow the user to configure if they wish to open a meeting directly as the default action instead of the calendar event, defaults to the existing behaviour.

## [1.3.0] - 2025-05-30

- Feat(create-event): Enable creating events with natural language duration string input.
- Chore(deps): Added `parse-duration`.

## [1.2.1] - 2025-05-30

- Changed "Copy Meeting Link" action shortcut to "cmd + shift + ," to not conflict with "Copy Event Title"

## [1.2.0] - 2025-05-30

- Added listing of calendars (request [#17411](https://github.com/raycast/extensions/issues/17411))
- Fix issue with timezones in calendar event creation using AI
  - Reported [#17601](https://github.com/raycast/extensions/issues/17601), [#17831](https://github.com/raycast/extensions/issues/17831), [#17585](https://github.com/raycast/extensions/issues/17585)
- Remove auto creation of Google Meet link on creating event using AI (request [#17802](https://github.com/raycast/extensions/issues/17802))
- No longer ask for confirmation when creating events without attendees
- Improved delete event confirmation

## [1.1.0] - 2025-03-04

### Changed

- Improved timezone handling across the extension
- Updated test fixtures to use explicit timezone offsets
- Modified contact search query handling for better partial matches

## [Initial Version] - 2025-02-25
