# Dottt

Your meetings from [Dottt](https://dottt.app) in Raycast's Root Search: what's
on now, what's next, and one key to join.

## Requirements

The [Dottt](https://dottt.app) Mac app, version 0.14 or later, signed in with
at least one calendar. The widget reads the agenda Dottt keeps on your Mac, so
there's nothing to configure: no account, API key or sign-in in Raycast.

## Today's Meetings widget

Add it from **Manage Widgets** in Raycast.

- Shows today's remaining meetings, three at a time: the title and "in 35m"
  or "12m left". Hover a countdown for the time range and meeting provider
- A meeting that's on, or starts within 5 minutes, gets a green **Join**.
  Press Enter on the card to join it, or click any meeting with a link
- Joins go through Dottt, so Zoom and Teams open in their apps and Dottt
  won't auto-join the same meeting again
- More than three meetings left? Page with ⌘⇧J / ⌘⇧K; the dots on the right
  show where you are
- Declined and all-day events are left out, the same as Dottt's menu bar

## Privacy

The widget only reads
`~/Library/Application Support/Dottt/agenda.json`, written by the Dottt app.
It makes no network requests and stores nothing.

## Development

```sh
npm install
npm run dev      # loads the extension into Raycast
npm test         # agenda selection and paging logic (node --test)
npm run lint
npm run demo     # preview with fake meetings (dev builds only)
npm run icons    # regenerate the page indicator images in assets/
```

`npm run demo -- <scenario>` writes a fake agenda that development builds
read for two hours (full day, meeting in progress, joinable soon,
back-to-back, stale, ...); `npm run demo -- off` goes back to your real
calendar. Store builds never read it.

`src/agenda.ts` has no Raycast imports, so its logic is tested with plain
Node; `src/widgets/today.tsx` is the widget.
