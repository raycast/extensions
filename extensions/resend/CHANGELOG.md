# Resend Changelog

## [Unread Emails Widget Improvements] - {PR_MERGE_DATE}

- Clicking an email in the Unread Emails widget opens its thread instead of the inbox list
- Show each email's sender and inbox in a tooltip on its icon, so the subject gets the full row

## [Widgets] - 2026-12-10

- Add an Unread Emails widget with unread email from every inbox or only the ones you choose, and a Mark as Read action
- Add an Email Metrics widget with emails sent and delivery, open, click, bounce, and complaint rates
- Upgrade Raycast API to 2.16.0

## [Inboxes, Usage, Suppressions, and Automations] - 2026-12-02

- Add an Inboxes command to browse inboxes, filter threads by folder, search, mark threads read or unread, archive or trash them, and reply or reply all
- Add AI tools for inboxes: list-inboxes, list-inbox-threads, search-inbox-threads, retrieve-inbox-thread, and reply-to-inbox-email
- Add get-usage to report plan limits and how much of them the account has used
- Add list-suppressions, add-suppression, and remove-suppression
- Add list-automations, list-automation-runs, and cancel-automation-run
- Filter list-received-emails by recipient and date range
- Upgrade the Resend SDK to 6.41.0 and Raycast API to 2.14.1

## [Add Careers View] - 2026-10-30

- Upgrade Raycast API to 2.8.0 and refresh vulnerable dependencies
- Display full application questions above short answer labels to avoid widening the form's label column
- Make sender preferences optional so browsing positions does not require email setup; require applicant details when applying
- Add Careers with open positions, application forms, local resume uploads, and review before submission
- Add list-positions, retrieve-position, and apply-to-position AI tools

## [Received Email and Expanded AI Tools] - 2026-08-31

- Add a Received Emails command with inbound message details and attachment downloads
- Add expiring share links and scheduled-email cancellation to the Emails list and detail views, with request failure handling
- Move contact workflows from deprecated audiences to segments, fix contact update semantics, and keep account deletion as a separate action
- Add AI tools for received email, temporary share links, email metrics, rescheduling, domains, templates, broadcasts, segments, topics, webhooks, and API logs
- Improve email sending with text and HTML bodies, URL attachments, headers, topics, idempotency keys, and stricter input validation
- Show custom headers in the send-email confirmation
- Move AI instructions and evals to `ai.yaml` and expand coverage across core read, write, and safety workflows
- Update the Resend SDK for current API coverage

## [OAuth Support] - 2026-07-09

- This update brings OAuth support

## [Use Resend SDK + Add Windows Support] - 2025-11-03

- Add Windows Support
- We now use Resend Node SDK

### API Keys

- Deletion is now optimistic

### Contacts

- Deletion is now optimistic
- Automatically reload after Update

### Domain

- Deletion is now optimistic

### Emails

- Resend now lets you fetch sent emails via API so no more need for local logging

## [Update Icons] - 2025-07-04

- Update Icons to reflect Resend's new Brand ([Brand Kit](https://resend.com/brand))
- Modernize extension to use latest Raycast config
- chore: remove `node-fetch`, `cross-fetch`

## [Added Region] - 2025-03-10

Added support for Tokyo region

## [Add AI Tools] - 2025-03-05

This release turns this extension into an [AI Extension](https://youtu.be/sHIlFKKaq0A).

Supported tools:

- Send, schedule, list, and cancel emails
- Create, update, list, and delete contacts
- Create, update, list, and delete audiences
- Create, update, list, and delete API keys

New preferences:

- `Sender Name`: Your default name for sending emails
- `Sender Email`: Your default email address for sending emails

## [Maintenance Release] - 2024-10-10

- Dark AND Light mode logo
- A new `useResend` hook has been added in an attempt to make code cleaner
- Update dependencies
- In `Domains`:
  - after "Adding" the list is automatically refreshed
  - the "Add New Domain" action has a Keyboard Shortcut
  - the "Delete Domain" action has a Keyboard Shortcut

## [Feature] - 2024-01-28

Added Contacts command which lets you fetch an non-paginated list of contacts from your different audiences and create, update and delete contacts.

## [Initial Version] - 2023-06-27
