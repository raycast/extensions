# RTK for Raycast

Check how much terminal output [RTK](https://github.com/rtk-ai/rtk) removed before sending it to a coding agent.

## Setup

1. Install the RTK CLI with `brew install rtk` or follow the [RTK installation guide](https://github.com/rtk-ai/rtk#installation). The extension was tested with RTK OSS 1.3.0 on macOS.
2. Run `rtk ls` in a project. Check that `rtk gain --daily --format json` returns the activity.
3. Open **RTK → Token Savings** in Raycast. If Raycast cannot find the executable, paste the absolute path from `command -v rtk` into **RTK Executable** in extension preferences.
4. Run **Manage Widgets** and select **RTK Savings**.

## Commands

- **Token Savings** shows a period total and daily rows. Change the period with ⌘P. Choose today, the last seven or thirty UTC days, or all time. Select a row to compare input, output, estimated savings and command count.
- **Command History** searches the recent entries returned by `rtk gain --history --format json`. RTK 1.3.0 returns up to 100. Arguments are omitted. An individual command can increase the output size and show negative savings.
- Press ⌘R in either command to read a fresh report.

## Widget

![RTK Savings Widget showing estimated savings and output reduction](media/rtk-widget.png)

**RTK Savings** shows estimated tokens saved and the percentage reduction. The ring represents the fraction of input tokens saved. On a narrow card, scroll to the second metric. Click to open the report or use the action menu for history. **Default Period** controls the widget and the initial view of the command. Raycast refreshes the hidden widget every five minutes.

## Reading the numbers

RTK estimates token counts to measure compression. Actual billing depends on the provider. The extension adds RTK’s daily saved-token counts for a date range and divides by total input tokens. It uses RTK’s own summary for all time. RTK can exclude oversized commands from its totals, so the raw history can include additional rows. A dash means there is no denominator.

No hooks are installed or changed. The extension executes only the local CLI's JSON reports. Command arguments, paths and report payloads are not written to extension logs. The [RTK icon](https://www.rtk-ai.app/brand/favicon/favicon-512.png) comes from the project website.

## Local development

Run `npm ci`, then `npm run dev`. Use `npm run build` to generate Raycast types and build, `npm run check` to type-check, `npm run lint` for Raycast validation and `npm test` for the parser and period tests. The tests use Node.js 22.13 or later.
