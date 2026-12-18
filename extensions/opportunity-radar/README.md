# Opportunity Radar

See what people wish their tools could do. Find a problem on Reddit or X, compare similar posts, and pin a feed to your Raycast widget on macOS or Windows.

**Public channels and local feeds are free.** You can use both without an account. Optional daily searches use [AgentRouter](https://www.agentrouter.to) credits after you approve them on the dashboard.

## Run from source on macOS or Windows

Install [Raycast](https://www.raycast.com/) 2.16 or later, Git and Node.js 22.22.2 or later. Run these commands in Terminal or PowerShell.

```sh
git clone https://github.com/pageonelab/agentrouter-raycast.git
cd agentrouter-raycast
npm ci
npm run dev
```

Leave the development command running. Open **Browse Public Channels** in Raycast and add **Opportunity Radar** in **Manage Widgets**. No environment file, provider keys or local server are required. The extension reads public data from `https://api.agentrouter.to` and [GitHub Trending](https://github.com/trending?since=daily).

To [test a distribution build](https://developers.raycast.com/basics/prepare-an-extension-for-store) before submitting a Store PR, let the first development build finish registering the extension, stop it with Ctrl+C, then run `npm run build`. Reopen the command or widget in Raycast. The local installation uses the same live data and runs without a development server. Running `npm run dev` again restores live reloading.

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

Breakout Repos reads the full GitHub daily chart directly and caches it for five minutes. Each rank and star count comes from the same page. If GitHub is unavailable, Raycast shows the last cached chart for up to 24 hours or unranked AgentRouter picks. Choose **Open GitHub Trending** to compare the current chart.

The public widget starts with one item from each available channel. Discussions favor unread posts. Their badges show time since posting, while feature requests show time since the last issue update. Breakout Repos keeps GitHub’s order even after you read a repository. New Launches shows the launch day and the Product Hunt rank when available. Hover over a badge for details.

## Follow a topic

Suppose a small team is moving from Slack to Discord to cut costs. How many other teams are looking for a cheaper chat app?

1. Select a post. If you see a related post count under **Explore**, click it to compare discussions. The **Compare Related Posts** command lists only discussions that have matches.
2. Choose **Track Similar Posts** to edit the products, topics, and sources. You can start a feed even if there are no related posts yet.
3. Choose **Continue to Save** to preview local matches, then **Save and Pin Locally**.
4. In **Manage Widgets**, enable **Opportunity Radar**. Choose **Cards** for larger headlines or **Compact List** for more posts.

Comparison runs locally. It looks for two or more shared terms in discussion titles and skips common words. It does not start a web search or use credits. Choose **Track Repository** on GitHub Trending or **Track This Product** on Product Hunt to start a feed for a specific project.

To start from scratch, open **Create Custom Feed**. Try `Slack, Discord, Microsoft Teams` under **Products** and `team chat, meeting notes` under **Include**. Local feeds match any listed product or phrase in the public posts from your selected sources.

Use **Manage Feeds** to edit a feed, pin a different one, or restore the public widget. Only one feed can be pinned at a time.

## Optional paid searches

Daily updates run a separate search for your filters, even when Raycast is closed.

1. In **Manage Feeds**, choose **Set up Daily Updates**. Sign in to AgentRouter with the same account in Raycast and your browser.
2. Review the filters, UTC hour, and daily spending limit per feed. Choose $0.05, $0.10, or $0.25. You can turn on email alerts for low balances and skipped updates.
3. Choose **Enable daily updates** on the dashboard to authorize recurring searches. A completed search can cost credits even if it finds no matches.

If your balance is too low, the search is skipped at no charge. Add funds to resume at the next scheduled time.

**To stop future charges**, open [Raycast settings in AgentRouter](https://www.agentrouter.to/signin?next=/settings/raycast) and choose **Stop updates**. An in-progress search may still be charged. Editing or deleting a local feed, disconnecting your account, or uninstalling the extension leaves the schedule in place. Review and approve edits on the dashboard to change an existing schedule.

## Privacy

- Local matching runs on this device. Raycast caches public results for up to 24 hours and keeps up to 300 story IDs and timestamps to prioritize unread posts.
- AgentRouter screens public titles and excerpts for spam and relevance with GPT-6 Luna. The extension requests the same public daily chart from GitHub for everyone, without sending feed filters. Repository names and metrics come directly from GitHub. Descriptions appear only when AgentRouter has a matching screened entry.
- **Sync Scheduled Feeds** uses read-only OAuth access to retrieve your feeds, matches, and balance. Raycast stores the tokens. When you set up daily updates, your draft filters travel to the dashboard in the URL fragment.
- **Copy AgentRouter Prompt** copies text to the clipboard.

## Contributing

Run `npm run typecheck`, `npm run lint` and `npm run build` before submitting changes. Raycast may require an organization member to sign in to the Raycast CLI to validate the publisher.

Keep API keys and provider credentials on the server. Before sharing logs, screenshots or bug reports, remove authorization headers, sign-in links, private feed filters and wallet details. Never paste secrets into a public issue or pull request.

## License

[MIT](LICENSE) · The app icon is the AgentRouter brand mark. See [third-party notices](THIRD-PARTY-NOTICES) for [Lucide](https://lucide.dev/) icons and source marks.
