# ShortSync

Create, schedule and manage your [ShortSync](https://www.shortsync.app) social media posts from Raycast on macOS and Windows. Post to Instagram, TikTok, YouTube, LinkedIn, X, Threads, Bluesky, Facebook, Pinterest and the other platforms you've connected in ShortSync.

## Commands

- **Create Post**: pick one or more connected accounts, write a caption, attach an image or video (optional), then publish now, schedule it for a date and time, or save it as a draft to finish in ShortSync (**Save as Draft**, Cmd/Ctrl + S). The accounts you posted to last time are picked for you, and **Select All Accounts** (Cmd/Ctrl + Shift + A) picks every account at once.
- **Scheduled Posts**: your upcoming posts, soonest first, with the platform, account and time. Publish a post now, cancel it or copy its caption. Switch to **Failed** to see posts that failed in the last 30 days and retry or remove them.
- **Next Scheduled Post** (menu bar, macOS only): shows when your next post goes out, the next few posts and how many posts failed. Refreshes every 10 minutes.

## Setup

1. Sign in to [ShortSync](https://www.shortsync.app) and open **Settings**, then **API, MCP & webhooks**.
2. Create an API key. A **workspace key** (`ss_live_`) works in one workspace. An **organization key** (`ss_acct_`) works in every workspace of your organization.
3. Paste the key into the extension's **API Key** preference when Raycast asks for it.

With an organization key, pick the workspace at the top of **Create Post**, or with **Switch Workspace** (Cmd/Ctrl + Shift + W) in **Scheduled Posts**. All commands, including the menu bar, use the workspace you picked last.

## Good to know

- Media files can be mp4, mov, webm, avi, mkv, jpg, png, webp, heic or gif. Videos can be up to 2 GB and images up to 20 MB.
- Accounts that can't post what you attached are skipped, and Create Post tells you which before it posts. For example, YouTube, Dailymotion and Vimeo take videos only, Google Business Profile and Blogger don't take videos, and Instagram, TikTok, YouTube, Pinterest, Snapchat and Pixelfed need an image or video.
- YouTube and Reddit posts need a title. If you leave the title empty, the first line of your caption is used.
- **Description** shows up when you pick YouTube, Pinterest, Tumblr, Reddit, WordPress, Ghost or Blogger. It's the longer text there (the post body on blogs), so you can keep a short caption for the other platforms. Leave it empty to use the caption.
- Settings you haven't set here (for example YouTube visibility or TikTok privacy) come from your saved defaults in ShortSync.
- Your plan's daily posting limits and monthly API requests apply. See [the limits](https://www.shortsync.app/docs/platforms/limits).

## Privacy

The extension talks only to the ShortSync API with your key. Your key is stored in Raycast's encrypted preferences.
