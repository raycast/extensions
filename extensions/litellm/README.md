# LiteLLM for Raycast

Track your [LiteLLM](https://docs.litellm.ai/) proxy usage without leaving Raycast.

## Commands

- **Menu Bar Spend** — show today's or this month's spend, with an optional monthly budget
  percentage in the title. Includes a per-model breakdown and quick links.
- **Usage** — a list of your spend / tokens / requests for **Today**, the **last 7 days**,
  the **last 30 days**, **This Week**, and **This Month**, plus your budget and a per-model breakdown.

## Widgets

Add these from **Manage Widgets** to see them at the top of Root Search:

- **Daily Spend** — today's spend, tokens and requests.
- **Monthly Spend** — month-to-date spend with a ring showing monthly budget progress (orange from
  80%, red when over budget), the remaining budget, tokens and requests.

Both widgets refresh every 15 minutes while Raycast is hidden and share their cache with the menu bar.
Press Enter on a card to open **Usage**. Cached values are marked stale when a refresh fails.

Usage covers the user who owns the virtual key, across their keys. Budgets are user-level limits.

## Authentication

The extension talks to your LiteLLM proxy using two things you enter in the command
preferences the first time you run a command:

### 1. Base URL

The URL of your LiteLLM proxy, e.g. `https://llm.example.com` (no trailing `/`). This is the
same host you point the OpenAI SDK at. Ask your LiteLLM admin if you're unsure.

### 2. Virtual Key

A LiteLLM **virtual key** (starts with `sk-`). Get one by either:

- Opening your LiteLLM dashboard (`<Base URL>/ui`) → **Virtual Keys** → **Create New Key**, or
- Asking an admin to mint one for you (`POST /key/generate`).

A regular, non-admin user-bound virtual key is enough — the extension reads your own usage via
`/user/daily/activity` and your user budget via `/user/info`.

> Your key is stored securely in Raycast preferences (as a password field) and is only sent to
> the Base URL you configure.

## Menu bar preferences

| Preference                      | Options                                     | Default    |
| ------------------------------- | ------------------------------------------- | ---------- |
| Menu Bar Spend Period           | Daily / Monthly                             | Daily      |
| Menu Bar Budget Percentage      | Show monthly budget percentage in the title | Off        |
| Menu Bar Usage Refresh Interval | 1 / 5 / 15 minutes                          | 15 minutes |

The period selects the dollar amount in the title: `🚅 $2.10` for today or `🚅 $540.00` for
month to date. The independent percentage checkbox adds the monthly percentage, e.g.
`🚅 $2.10 · 45%`. The opened dropdown shows dollar amounts and budget details without percentages.

Raycast schedules the command every minute; the extension reuses cached usage until the selected
interval has elapsed. Actual background timing may vary with macOS scheduling. Opening **Usage**
revalidates usage immediately. **Refresh** in either command forces a refresh of both usage and budget.

## Automatic budget

The extension retrieves `max_budget`, `spend`, `budget_duration`, and `budget_reset_at` from
`GET /user/info`. There is no manual budget setting.

Budget information is shared between commands and cached for **24 hours** using stale-while-revalidate:
cached information appears immediately; once expired, it refreshes in the background. A failed
refresh retains the last successful value and shows a cached-status message. Changing the Virtual
Key or Base URL invalidates both the budget and usage caches. Cache identity uses a hash, not the key itself.

For monthly budgets (`1mo`), **This Month** shows the percentage used. The **Monthly Budget** row
shows spent / limit, remaining amount (or overage), and the reported reset time. Share Usage includes
these details too. Percentages and remaining amounts use fresh calendar-month activity totals divided
by the cached limit, so they can differ from the gateway's own budget counter. Activity dates use
your local calendar; reset timestamps are displayed in your local timezone.

Other budget periods are labeled with their duration and show the gateway's cached spend snapshot
with its fetch time; they do not produce a monthly percentage. Missing user limits are shown as
**No user limit set**. A zero-dollar limit is displayed without a percentage. Usage remains available
when budget information cannot be retrieved.

## Setup

1. Install the extension.
2. Run **Menu Bar Spend** or **Usage** — Raycast will prompt for the Base URL and Virtual Key.
3. Paste both values. Usage should appear immediately.

You can change these later via **Configure Extension** (`⌘ ,` on any command) or the extension's
preferences in Raycast.

## Troubleshooting

- **"Unauthorized"** — double-check the Virtual Key and that the Base URL matches your proxy.
- **"Could not reach …"** — verify the Base URL is reachable from your machine.
- **No menu-bar percentage** — enable **Menu Bar Budget Percentage**. Percentages require a positive
  monthly (`1mo`) user limit from the gateway.
- **Budget unavailable** — check that your proxy supports `/user/info` and your key can read its owner's budget.
- **Cached budget** — an expired budget refresh failed or is still in progress. Use **Refresh** to retry immediately.

## Development

Run `npm run dev` to load the extension into Raycast. Validate with `npm test`, `npm run lint`, and
`npm run build`. Tests cover cache expiry, credential changes, refresh intervals, and budget calculations.
