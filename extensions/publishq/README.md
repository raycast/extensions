# PublishQ

Create, schedule and publish social media posts with [PublishQ](https://publishq.com) without leaving Raycast. One post goes to any mix of X, LinkedIn, Bluesky, Threads, Facebook, Instagram, TikTok and YouTube.

## Setup

1. Sign in to PublishQ and open **[publishq.com/app/api-keys](https://publishq.com/app/api-keys)**.
2. Create a key with these scopes: `posts:read`, `posts:write`, `accounts:read`, `workspaces:read`, `workspaces:write`, `media:read` and `media:write`.
3. Copy the key (it starts with `pq_live_`) and paste it into the **API Key** field in the extension preferences.

If you open a command without a key, it shows a **Get API Key** button that takes you to that page.

Connect your social accounts in PublishQ at [publishq.com/app/accounts](https://publishq.com/app/accounts). They show up in Raycast right away.

## Commands

- **Create Post**: write the text, attach images or videos, pick a workspace and the accounts, then save a draft, schedule it for a date and time, or publish it now. With a TikTok account picked, the form shows TikTok's options: who can view the post, comments, duets and stitches, content disclosure and the AI label. Unsent text is kept as a draft when you close the form.
- **Search Posts**: browse your posts by status with their media and stats. Edit or reschedule drafts and scheduled posts, publish a draft now, retry a failed account, open a post in PublishQ or on the platform, or delete it.
- **Search Media**: browse the images and videos in your media library by type or folder, and start a post with one.
- **List Accounts**: see your connected accounts by workspace with their followers and other stats, and start a post for one of them.
- **Create Workspace**: create a workspace for a set of accounts.
- **Show Usage**: your plan, this cycle's posts, accounts, storage and today's posts per platform.

Instagram, TikTok and YouTube need at least one image or video. PublishQ checks each platform's rules (length, media count, formats) and the extension shows its message if something has to change.

## Privacy

The API key is stored by Raycast as a password preference and is only sent to `publishq.com`.
