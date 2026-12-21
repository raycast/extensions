# Aikoa for Raycast

**Needs Aikoa Pro.** The extension adds tasks through Aikoa's API, which is part of the Pro license: a single payment, not a subscription. Every new Aikoa account gets all of Pro free for 14 days, so you can try the extension first. After the trial, the planner's basics stay free, but adding tasks from Raycast needs Pro. See [pricing](https://aikoa.app/#features-and-pricing).

Two commands, wherever you are on your Mac: **Add Task** puts a task in Anytime, and **Add Task to Today** puts it on today in your Aikoa planner. Type a title, and an optional note, and press Return.

## Setup

1. In Aikoa, open **Settings → Connections → API access** (Pro) and create a token.
2. Run **Add Task** once and paste the token into the extension's preferences.

## Usage

**Add Task** or **Add Task to Today** → type the task → <kbd>Tab</kbd> for a note → <kbd>Return</kbd>.

"Today" is today in the timezone of your Aikoa settings. With weekends hidden in Aikoa, **Add Task to Today** on a Saturday or Sunday puts the task on Monday, and the message says so.

More in the guide: [aikoa.app/guide/raycast](https://aikoa.app/guide/raycast).

`Aikoa URL` defaults to `https://aikoa.app`; change it only to point at another Aikoa server.
