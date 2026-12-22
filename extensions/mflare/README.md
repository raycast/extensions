# MFlare

Check your Cloudflare Usage against its Quota, your Workers with their latest Deployments and Builds, Build Logs, and Web Analytics, from Raycast. The extension reads all of this from the [MFlare](https://mflare.yuy1n.io) app on your Mac, which keeps it up to date in the menu bar. The app isn't included here.

## Requirements

- **MFlare Pro.** MFlare is free to download, but the Raycast extension only works with **MFlare Pro**, a separate one-time purchase. On MFlare Free, every command shows "Raycast needs MFlare Pro". See [mflare.yuy1n.io](https://mflare.yuy1n.io/#pricing) for pricing.
- MFlare running on the same Mac, signed in to at least one Cloudflare Account.
- macOS 14 or later.

## Setup

1. In MFlare, open **Settings › Integrations** and turn on **Raycast**.
2. Click **Copy Connection**. The connection looks like `mflare://127.0.0.1:47823?token=…`.
3. Run any MFlare command in Raycast and press <kbd>↵</kbd> to paste the connection. When it's on the clipboard, it's filled in for you.

The connection only reaches MFlare on this Mac (`127.0.0.1`), and its token is used for nothing else. The extension keeps it in Raycast's encrypted local storage. If you change MFlare's port or regenerate the Raycast token, copy the connection again and use **Change Connection…** from any command's actions (<kbd>⌘</kbd> <kbd>K</kbd>); **Clear Connection** forgets it.

## Commands

- **Cloudflare Usage** shows the Usage of each Cloudflare service (Workers, Durable Objects, KV, R2, D1, Browser Run and Stream) against its Quota, with the estimated overage on the Workers Paid plan.
- **Cloudflare Workers** lists your Workers with their latest Deployment or Build. Open a Worker to see its history, and open a Build to read its Build Log, which updates while the Build runs.
- **Cloudflare Web Analytics** lists the sites that had a page load in the past 7 days. Open a site, or one of its hostnames, to see visits, page views, Core Web Vitals and the breakdowns shown in MFlare.

With more than one Cloudflare Account in MFlare, pick the Account from the dropdown next to the search bar.

## Widgets

Optional cards in Root Search. Add any of them from **Manage Widgets**. Each one follows the Cloudflare Account currently shown in MFlare, reads when the card is shown, and refreshes about every 5 minutes while Raycast is hidden. Press Return on a card to open the matching command. The cards use the same connection as the commands, and need MFlare Pro.

Each widget has an optional **Account** preference that accepts a Cloudflare Account name or ID. Leave it empty to follow MFlare's Current Account. If MFlare is briefly unreachable, a card keeps showing its last successful fetch, marked stale.

- **Usage Quotas** shows visible Usage that has a quota. Quotas at a hard limit come first, then the fullest. On the Free plan, a full quota is a hard limit. On Workers Paid, usage past an included allowance is billed, and the card says so. If no plan was chosen, the quotas assume Free.
- **Worker Activity** shows the latest Deployment or Build for each Worker. Failures and builds in progress come first. It doesn't read Build Logs.
- **Site Traffic** shows visits and page views for one site as charts over the selected **Period**: last 24 hours (default), 7 days, or 30 days, with the change from the previous period when MFlare has it. Its **Site** preference accepts a site name, host (domain), or Site ID; leave it empty to use the busiest site from the last 7 days.

## Troubleshooting

- **Can't reach MFlare**: make sure MFlare is running and Raycast is on in its Settings › Integrations.
- **MFlare didn't accept the connection**: the token was regenerated. Copy the connection again and paste it.
- **Raycast needs MFlare Pro**: activate a license in MFlare's Settings › License.
