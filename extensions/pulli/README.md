# Pulli

Add downloads to [Pulli](https://pulli.app), the native download manager for Mac, and control them from Raycast. Pulli calls a download a fetch.

## Setup

You need the Pulli app and a paid Pulli Pro license (monthly, yearly, or lifetime — see [pulli.app/pricing](https://pulli.app/pricing)).

1. Install Pulli from [pulli.app](https://pulli.app) and open it.
2. In Pulli, open **Preferences → Connected apps**.
3. Turn on **Enable CLI & local integrations**.

There is no account to connect and no token to paste. Pulli only accepts connections from your own user on this Mac. Turn the switch off to cut Raycast off.

## Commands

| Command | What it does |
| --- | --- |
| Add Fetch | Adds a URL, a magnet link, or the full path of a `.torrent` file. |
| Show Fetches | Lists your fetches. Start, stop, open, or remove them. |
| Show Finished | Lists finished fetches, newest first. |
| Scheduler | Shows whether Pulli may fetch right now, lets you force it active or asleep, and edits scheduled hours, active days, prevent sleep, and retry settings. |

Add Fetch opens Pulli if it is closed and adds the fetch without starting it. Your scheduler settings in Pulli decide when it runs.

## Widgets

Add Pulli widgets to Root Search with Raycast's **Manage Widgets** command.

| Widget | What it shows |
| --- | --- |
| Active Fetches | Live progress, speed, and start or stop controls for active downloads. |
| Recent Finished | Your newest completed files, ready to open or reveal in Finder. |
| Scheduler | Live countdown to the next schedule boundary, with Force Sleep and Force Active on Enter. |
| Fetches Overview | Active count, total download speed, scheduled count, and finished count. |

## Raycast AI

Mention `@pulli` in Raycast AI to list, add, pause, and resume fetches, or to check, force, and update the scheduler. For example:

- `@pulli what's fetching right now?`
- `@pulli pause everything`

Raycast asks you to confirm before anything changes.

## Shortcuts

| Action | Shortcut |
| --- | --- |
| Start or Stop | `⌘` `⇧` `P` |
| Start over | `⌘` `⇧` `R` |
| Open File | `⌘` `O` |
| Reveal in Finder | `⌘` `⇧` `F` |
| Quick Look | `⌘` `Y` |
| Copy URL | `⌘` `⇧` `C` |
| Copy File Path | `⌘` `⌃` `C` |
| Open Pulli | `⌘` `⇧` `M` |
| Remove from Pulli (keeps the files) | `⌃` `X` |
| Move to Trash | `⌃` `⇧` `X` |

In Scheduler, `↵` on the status row switches between active and asleep, `↵` on a setting toggles or edits it, `⌘` `⇧` `F` returns to your schedule, `⌘` `E` edits your schedule, `⌘` `⇧` `H` toggles scheduled hours, `⌘` `⇧` `P` toggles prevent sleep, and `⌘` `⇧` `,` opens Scheduler preferences in Pulli.

## Troubleshooting

| Message | What to do |
| --- | --- |
| Pulli isn't listening | Open Pulli and check that **Enable CLI & local integrations** is on. It needs Pulli Pro. |
| Pulli timed out | Pulli is open but not answering. Bring it forward and check. |
| Update Pulli | Your version of Pulli is too old for this action. Update it. |
| Bad response from Pulli | The extension and the app don't match. Update both. |
