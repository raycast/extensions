---
name: corsair-meeting-prep
description: "Prepare the user for a meeting from their own data in Corsair - who is attending, the latest email and chat with them, open issues and deals that involve them, and what was agreed last time. Use when the user asks to prep for a meeting, who they are meeting next, or what to know before a call."
license: MIT
---

Use this skill to brief the user before a meeting from the apps they connected to Corsair.

## Steps

1. Find the meeting. If the user named it, `search` for it; otherwise `search` "my next meeting" with the user's `timeZone`. Open the event with `search` and its `ids` to read attendees and the description.
2. For each attendee outside the user's own domain (at most five), `search` their name or email for the latest email, chat and documents. Pass `about` with the email address when you have it.
3. `search` the company name for open issues, CRM deals and recent threads.
4. `memory_search` the people and company for anything the user asked Corsair to remember.

## Writing the brief

- Open with the meeting: title, time in the user's zone, and a join link if there is one.
- One short paragraph per attendee or company: who they are to the user, the last exchange with a link, and anything still open.
- A "Since last time" list of decisions and promises found in the records, each linked to its source.
- Suggested questions or agenda points, at most five.
- Only state what the records say. If you found nothing about someone, say so rather than guessing.
