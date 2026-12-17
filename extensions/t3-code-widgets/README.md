<img src="assets/icon.png" width="72" height="72" alt="">

# T3 Code for Raycast

Three [Raycast widgets](https://developers.raycast.com/api-reference/widget) and the **Show T3 Code Activity**, **Configure Providers and Pools** and **Hide Environments in Widgets** commands for macOS. Tested against T3 Code 0.1.16 and built with Raycast API 2.17.1.

![Environments, Provider Usage and Thread Updates side by side in Raycast](media/widgets.png)

## Get started

1. Start T3 Code on this Mac. The extension uses the local T3 server and the CLI installed at `~/.t3/bin/t3`. If the CLI is missing, install it from T3 Code.
2. Install the extension from the Raycast Store, or use the development setup below.
3. Run **Manage Widgets** in Raycast, search for **T3 Code**, and add **Thread Updates**, **Provider Usage**, and **Environments**. Widen cards if long names get cut off.
4. For each linked machine, run **Show T3 Code Activity**, select its row under **Environments**, and choose **Connect Environment**. Check the machine name and confirm. This needs a full-access T3 link and a reachable HTTPS address. Until paired, the row shows link availability and dashes for unknown metrics.

## Reading the cards

See full-width examples of [Thread Updates](media/threads.png), [Provider Usage](media/providers.png) and [Environments](media/environments.png).

- **Thread Updates** prioritizes questions, approvals, sign-in requests, guest messages, and plans ready for review across connected machines. When nothing needs attention, it shows working threads or “No active threads”. The left icon shows the T3 project. Hover over it for the project name. Threads on linked machines also show a device icon. The bot icon counts running subagents and disappears at zero. The timer shows seconds for the first minute, then whole minutes, then hours and minutes. The rightmost logo shows the selected model family or provider. Click a thread to open it.
- **Provider Usage** shows the percentage of quota left in up to two periods per account. For example, `5h` and `7d` show five-hour and seven-day quotas. If several models share a period, the card shows the lowest remaining percentage. Orange means 25% or less remains, and red means 10% or less. A spinning white ring indicates a working provider. Hover over the logo for machine names or a percentage for reset details. Select a provider in the overview for all its limits.
- **Environments** shows CPU usage, memory used, and active threads by default. Green means reachable, grey means inactive, and red means T3 reports severe pressure or CPU or memory usage is at least 90%. Click a row marked **Link** to open the overview and pair the machine. A crossed-out Wi-Fi icon means the machine is offline. An unpaired machine shows **Link** again once link discovery finds it reachable. A dash means no reading. A zero is a measured value. By default, machines with readings come first, then machines to link, then offline ones. Turn off **Connected machines first** in the widget's settings to keep T3 Code's order. To leave a machine out of every Environments card, right-click it in **Show T3 Code Activity** and choose **Hide in Environments** (⌘⇧H). Choose **Hide Threads in Thread Updates** (⌘⇧T) to leave its threads out of every Thread Updates card. The same actions show them again. To see and edit the full list for both widgets, right-click either card and choose **Hide Environments in Widgets**, or run that command from Raycast.

The extension groups usage by provider, account and workspace across connected machines. It prefers the newest reading with usable limits. When a machine omits account details, multiple matching reset timestamps for the same provider instance can identify a shared quota. Identical percentages alone never merge accounts.

Raycast fits nine rows at three-quarter or full width, six at half or two-thirds width and three on smaller cards. Rows that don't fit go on extra pages, shown as dots on the card's right edge. Open **Show T3 Code Activity** for the full lists. Thread and provider changes stream while the cards are visible. Resource readings refresh every five seconds and link discovery runs every 30 seconds. Raycast can briefly show its last saved card on reopening.

## Widget settings

Set **Maximum Threads**, **Maximum Environments**, or **Maximum Providers** on each card to 3, 6, 9, or 12 rows. All three default to 9. The limit applies after filtering and grouping. Raycast handles paging automatically. On a wide card with 12 rows, the first page shows 9 and the second shows 3.

- **Thread Updates** can hide the project icon, show this Mac's device icon on local threads (off by default), or hide the device icons of linked machines.
- **Environments** shows up to three readings per machine, chosen under **Status 1** to **Status 3**: CPU usage, memory usage, free disk space, disk usage, or active threads. Choose **None** to show fewer. Only readings T3 Code reports are offered, so GPU and temperature readings aren't available.

## Configure provider usage

Open a **Provider Usage** widget's settings in Raycast. Each pinned widget keeps its own settings.

- **Display** switches between twin rings, nested rings, and percentages only. In nested mode the outer ring represents the first period.
- **Accounts** defaults to one row per account. Combine accounts by provider, show all accounts in one row, or choose **Custom Pools** to use the pools described below.
- **Combined Quota** chooses how combined rows count quota left.
- **First Ring**, **Second Ring**, **First Percentage**, and **Second Percentage** each take one of 12 preset colors. Low-quota warnings take priority.

The **Configure Providers and Pools** command holds the choices that depend on your own accounts, which widget settings can't list. Run it in Raycast or open it from the **Provider Usage** action panel, and press **⌘ Return** to save. It applies to every Provider Usage widget.

- **Providers** accepts multiple selections. Leave it empty to show every provider.
- **Custom pools** decide which accounts share a row when a widget's **Accounts** setting is **Custom Pools**.
- **Plan weights** set each subscription's relative quota for **Weight by Subscription**.

Display, account and color choices saved by older versions of this command are no longer used.

### Split accounts into pools

For example, select only **Claude** under **Providers** in **Configure Providers and Pools**, and choose **Custom Pools** and **Add Percentages** in the widget settings. Back in the command, name the first pool **Claude $500** and select the two $500 accounts under **Members**. A second pool appears. Name it **Claude $20** and select the $20 account. Prices are just labels.

Each account can belong to one pool. Unassigned accounts appear separately after the pools. Clear every member of a pool to remove it. Offline or filtered members keep their assignments. A pool with no visible members is hidden until one returns.

Combined rows use up to two matching periods. A missing reading is excluded from that period. Hover over a percentage to see which accounts contributed and when they reset.

- **Weight by subscription** averages remaining percentages in proportion to quota. A 1× account with 80% left and a 5× account with 20% left give 30% remaining. The extension recognizes explicit multipliers such as `5x` in a plan or sign-in label and otherwise uses 1×. Enter the relative quota of each subscription in **Configure Providers and Pools** to override the weights. Clear a field to resume automatic weighting.
- **Add percentages** counts 100% per reporting account. Two accounts with 80% and 60% left show 140% out of 200%, so the ring is 70% full. Warnings use the fraction remaining.

## Access and compatibility

The extension checks the local server identity against T3's environment ID. It asks the CLI for an eight-hour session with `orchestration:read` and `access:read`. Raycast's [encrypted local storage](https://developers.raycast.com/api-reference/storage) holds sessions and linked machine names and IDs. T3's shell stream includes thread summaries. Raycast may cache displayed titles and metrics.

**Connect Environment** uses a temporary 45-second local session with `access:write` and `orchestration:read` to ask the linked server for a pairing code. Only the resulting remote `orchestration:read` session is saved. Revoke the Raycast session in the remote T3 Code access settings to disconnect it. Pair again after it expires. No provider API keys are needed.

The extension uses T3 Code's [version 2 orchestration protocol](https://github.com/pingdotgg/t3code/blob/v0.1.16/packages/contracts/src/rpc.ts). Future changes to T3's RPC or CLI may require an extension update.

## Development

Use Node.js 22.22.2 or newer, npm, and a widget-capable Raycast installation.

```sh
npm ci
npm run dev
```

Run `npm test`, `npm run typecheck`, and `npm run lint:local` for offline checks. Run `npm run build` for a local Raycast build or `npm run bundle` for the installable archive. The separate `npm run lint` command also validates the manifest's author against the Raycast Store.

Device and provider icon credits are in [the asset notices](assets/NOTICE.txt).
