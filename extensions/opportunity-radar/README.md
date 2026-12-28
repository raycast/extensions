# Opportunity Radar

See what people wish their tools could do. Find a problem on Reddit or X, compare similar posts, and show the topics you follow side by side in Raycast on macOS or Windows.

**Public channels are free.** No account is required. Personal tracks use [AgentRouter](https://www.agentrouter.to) credits when searches run. You can see the estimate and set spending limits in Raycast.

## Find a problem worth solving

Open **Browse Public Channels** and choose a channel. Select an item and press Enter to open the original Reddit or X post, GitHub repository or issue, or Product Hunt page.

| Channel | What you’ll find |
| --- | --- |
| Pain Points | Tasks people struggle with on Reddit and X |
| Switching | People evaluating replacements for software they use or explaining their own migration |
| Breakout Repos | Projects on GitHub Trending |
| New Launches | Product Hunt snapshots by Pacific date. Hover over a rank to see the collection time. |
| Feature Requests | Open GitHub issues asking for concrete software changes, excluding pricing debates and issues labeled as duplicates |

AgentRouter refreshes its public posts every six hours. Pain Points and Switching each show up to 20 screened posts. Posts from the past 72 hours come first. Older posts can fill open spots for up to seven days after publication. A post can qualify for both channels and appears once in combined views.

AgentRouter prepares both daily charts. **Breakout Repos** preserves GitHub Trending order, with ranks and stars from the same snapshot. **New Launches** uses today’s Product Hunt leaderboard in Pacific time. When Product Hunt hides ranks, you see the source order without rank numbers. Neither chart goes through AI screening. The live sites may change between updates.

## Choose what appears in the widget

Enable **Opportunity Radar** in **Manage Widgets**. Full-width **Cards** starts with Pain Points, Switching, Breakout Repos and New Launches. Each position keeps its channel as you turn pages. A short list leaves an empty position.

Open **Customize Widget** to swap in Feature Requests or a personal track. Match the column count to the space Raycast gives the widget. Full width fits four Cards or three Compact List columns. Change this setting after resizing. Raycast displays up to twelve items in total. Hiding a track leaves its schedule running.

[See both layouts and the setup screens](https://github.com/pageonelab/agentrouter-raycast/tree/main/docs/screenshots)

## Track a topic with AgentRouter

To view your saved feeds, open **Browse Public Channels** and choose **Sign In to AgentRouter** under **My Feeds**. After you sign in, your feeds appear in the same list under your account email.

**Upgrading from the first release?** My Feeds now shows only tracks saved in AgentRouter. Old local filters stay on your device. They are never uploaded or turned into paid searches. To track one of those topics, create a new feed.

1. Open **Browse Public Channels** and select **Create Custom Feed** at the bottom of **My Feeds**. Sign in with AgentRouter if prompted. If you previously connected with read-only access, reconnect once to manage your tracks. Signing in and checking the estimate are free.
2. Enter a short name and describe **What to find**, such as “Find teams looking for a Slack alternative because of pricing.” Choose your sources. **Track Similar Posts** can fill in a draft from a discussion.
3. Choose a schedule and time zone. Open either limit and type a USD amount such as `0.15`, then press Enter. You can also select a preset or **Unlimited**.
4. To pin the track, check **Show in widget** and choose the position to replace. Select **Create Track** to start the first paid search immediately. Results appear automatically in Raycast.
5. Open **Manage Feeds** or go to **My Feeds** in **Browse Public Channels**. Use the Actions menu to edit a feed, stop or resume updates, or delete it. **Stopped Feeds** keeps past results available. Changes sync with the [AgentRouter dashboard](https://www.agentrouter.to/signin?next=/settings/raycast). Widget positions stay on this device.

For a free comparison, select a related post count or open **Compare Related Posts**. This compares existing titles on your device. Starting a paid track is optional.

AgentRouter creates a search plan for free when you save. Changing your description or sources replaces that plan. Renaming a feed or changing its schedule or budget keeps the plan. Existing keyword feeds keep their original searches until you change the description or sources.

Reddit and X use separate searches. GitHub uses recent open issues or the daily Trending list. Product Hunt uses today’s launches. AgentRouter checks candidate posts against your description and returns up to 20 matches.

For a fresh search, choose **Run Again** in the feed’s Actions menu. If a search finds no matches, **Run Again** and **Edit Track** appear directly in the list. Review the estimate before starting a paid search. Refreshing the list or saving an edit does not start an extra search.

## Charges and stopping updates

AgentRouter runs the searches even when Raycast is closed. The estimate uses current rates and includes the first search in the next 24 hours. A backup lookup for Product Hunt can cost extra. **Unlimited** removes only the selected limit. Wallet and account limits still apply. Each update may use more than one source. Completed searches can cost credits even if they find no matches. When the daily limit is reached, some searches may be skipped until the next UTC day. AgentRouter emails you if funds run low, a limit blocks a search or an update fails. Add funds to resume a paused track at the next scheduled time.

**To stop future charges**, choose **Stop Updates** or **Delete Track** in **Manage Feeds**. Stopping keeps your matches. Deleting removes them. If you’ve uninstalled the extension, you can still manage your tracks on the [dashboard](https://www.agentrouter.to/signin?next=/settings/raycast). An in-progress search may still be charged. Removing the widget, signing out, or uninstalling the extension leaves the schedule in place.

## Privacy

- Raycast stores widget positions, caches public channels for up to 24 hours, and remembers up to 300 opened story IDs and timestamps. Personal results are held in memory.
- The extension reads your email from `GET /v1/me` to show which account is connected in **My Feeds** and Raycast settings. Signing out replaces personal feeds in the widget with public channels. Signing back into the same account restores your layout. Scheduled searches continue until you stop them.
- Raycast reads the [public feed](https://api.agentrouter.to/v1/raycast/public) without signing in. When connected, Raycast stores the OAuth tokens. The extension can read your balance and matches, manage tracks and schedule paid searches. It sends the description, sources, limits and schedule to AgentRouter for estimates and saves.
- AgentRouter sends the description and selected sources to Luna to prepare your plan. It checks new public excerpts against the description. Leave private details and credentials out of your description. Scheduled searches send relevant terms to the selected providers through AgentRouter. AgentRouter uses GPT-6 Luna to review public posts and GitHub issues for Pain Points, Switching and Feature Requests. This review receives excerpts without wallet details or tracking settings.
- **Copy AgentRouter Prompt** copies text to the clipboard.

## License

[MIT](https://github.com/pageonelab/agentrouter-raycast/blob/main/LICENSE) · The app icon is the AgentRouter brand mark. See [third-party notices](https://github.com/pageonelab/agentrouter-raycast/blob/main/THIRD-PARTY-NOTICES) for [Lucide](https://lucide.dev/) icons and source marks.
