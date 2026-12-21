# Brim

See the usage limits of every AI agent you've connected to Brim, plus tokens and cost, in Raycast. Type `cc` to open it.

Usage Limits comes first. Each agent gets its own subheading with its limits, reset times and an estimate of where you'll end up. To change the order, use **Move Agent Up** or **Move Agent Down** in the actions menu.

## Commands

- **See Usage** shows limits, then tokens and cost for today, this week and this month, recent sessions, total cost and models. Choose which sections appear in its preferences.
- **Claude Usage in Menu Bar** keeps Claude's limits and usage in the menu bar. Its preferences set the title, icon and sections.
- **Claude Code Stats** puts your usage in its own subtitle in Raycast's root search, updated every 5 minutes once you've run it. Set the text with the Subtitle Template preference, such as `Today: {dailyCost}`. You can use `{dailyCost}`, `{dailyTokens}`, `{dailyInputTokens}`, `{dailyOutputTokens}`, `{dailyRatio}`, `{monthlyCost}`, `{monthlyTokens}`, `{monthlyRatio}` and `{usageLimit}`.

## Widgets

Run **Manage Widgets** in Raycast to add them to Root Search.

- **Agent Limits** shows each agent's most used limit as a ring.
- **All Limits** lists every limit with its usage and reset time.
- **Limit Status** says whether any limit is at 70% or more.
- **Next Reset** counts down to the next limit that resets, leaving out limits you haven't used.
- **Claude Code Cost** shows estimated cost today, this week and this month, and today's tokens.
- **Claude Code Trend** charts daily estimated cost and tokens over 30 days.
- **Claude Code Session** shows the running five-hour session, with its estimated cost and tokens.

Agents keep the order you set in See Usage.

## Setup

Limits for every agent come from [Brim](https://github.com/tapariapurv/brim), a free Mac menu bar app. Without Brim, choose **Set Up Claude Code Feed** on Usage Limits: Claude Code then hands the extension its session and weekly limits after each reply in the terminal. Brim uses the same feed, so installing both adds nothing twice. The extension makes no calls to Anthropic and needs no Keychain access, so it can't use up your rate limit.

The Today, This Week, This Month, Sessions, Cost and Model sections read Claude Code's own logs on your Mac. Costs are estimates from public model prices. The menu bar and AI tools show Claude limits only.

## Credits

A fork of [ccusage for Raycast](https://github.com/raycast/extensions/tree/main/extensions/ccusage) by nyatinte and contributors (MIT). Not affiliated with Anthropic.
