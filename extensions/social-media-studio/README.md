# Social media studio

Write, schedule, and track social media posts, and answer your inbox, from Raycast with [Social media studio](https://so-me.studio).

**Needs a paid plan.** The extension uses the Social media studio REST API, which is part of the paid plans
and their trial, not the free plan. See the plans at [so-me.studio/pricing](https://so-me.studio/pricing).

## Setup

1. Sign in to [Social media studio](https://app.so-me.studio) and connect your social accounts.
2. Start a paid plan or its trial ([pricing](https://so-me.studio/pricing)), then create an API key in the app
   under **Settings → API keys**.
3. Open one of the extension's commands and paste the key into the **API Key** field. Raycast keeps it
   in the extension's preferences, and the extension sends it only to `https://api.so-me.studio`.

## Commands

- **Create Post**: choose one or more accounts, write the post, add pictures or a video, and publish it now,
  schedule it, or save it as a draft. Works with X, LinkedIn (profiles and Pages), Facebook, Instagram,
  Threads, Bluesky, and Mastodon. TikTok, YouTube, and Pinterest posts are made in the app.
- **Save Selection as Draft**: saves the text you have selected in any app as a draft post.
- **Scheduled Posts**: the posts waiting to go out. Change the text or the time, or unschedule a post.
- **Failed Posts**: why a post failed. Change it and publish it again.
- **Inbox**: unread or all messages and comments. Read a conversation, reply (with your saved replies too),
  and resolve it.
- **Analytics**: reach, views, engagement, and new followers of all accounts or one of them, for 7, 28,
  or 90 days, compared with the period before.
- **Unread and Failed**: a menu bar item with the number of unread messages and failed posts. It refreshes
  every ten minutes and does not use up your plan's monthly API calls.
- **Open Social Media Studio**: opens a page of the app, such as the calendar, the team, or billing.

The Inbox and Analytics commands need a plan that includes them. A scoped API key needs
`accounts:read`, `posts:write`, `media:write`, `inbox:write`, and `analytics:read` for all the commands.

## Support

Questions or problems: open a support ticket in the app, or use the contact form on
[so-me.studio](https://so-me.studio/contact-us).
