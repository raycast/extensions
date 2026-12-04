---
name: corsair-daily-brief
description: "Catch the user up on their day across every app connected to Corsair: what's new in email, chat, issues and docs, what needs a reply, today's meetings, and the to-dos waiting on them. Use when the user asks what they missed, what's new, what needs them, or for a morning or end-of-day brief."
license: MIT
---

Use this skill to build a short brief from Corsair. Corsair has already synced the user's apps, so a few calls answer it.

## Steps

1. Call `my_items` for the to-dos. Items marked `needsYou` lead the brief. If it fails because the user has no repo connected, go on without to-dos and don't mention the error.
2. Call `search` with the user's own question when they gave one ("what did I miss since yesterday"), otherwise with `query: "what needs my reply"` and the user's `timeZone`. Run a second `search` with `sort: "recent"` for what is new today.
3. If the user has a calendar connected, `search` "my meetings today" for the day's events.
4. When a `search` reply names an app it could not read (a reconnect it needs), say which one in one line and offer `get_connect_link`.

## Writing the brief

- Lead with what needs the user: replies they owe, items marked needs you, meetings in the next few hours.
- Then what's new, grouped by app, a line each. Link every record that has a URL, with its title as the link text.
- Leave out notifications that need nothing (receipts, newsletters, bots) unless the user asked for everything.
- Say how far back the search looked when the reply gives it. Never present `near_misses` or records marked possible as answers.
- End with at most three suggested next steps the user can say yes to, like adding an item or drafting a reply.
