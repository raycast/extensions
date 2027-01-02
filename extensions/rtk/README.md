# RTK for Raycast

Check how much terminal output [RTK](https://github.com/rtk-ai/rtk) removed before sending it to a coding agent.

## Setup

1. Install the RTK CLI with `brew install rtk` or follow the [RTK installation guide](https://github.com/rtk-ai/rtk#installation). The extension was tested with RTK OSS 1.3.0 and 1.4.0 on macOS.
2. Run `rtk ls` in a project. Check that `rtk gain --daily --format json` returns the activity.
3. Open **RTK → Token Savings** in Raycast. If Raycast cannot find the executable, choose the file under **RTK Executable** in extension preferences. Run `command -v rtk` in Terminal to find it.
4. Run **Manage Widgets** and select **RTK Savings**.

## Commands

- **Token Savings** shows a period total and daily rows. Change the period with ⌘P. Choose today, the last seven or thirty UTC days, or all time. Select a row to compare input, output, estimated savings and command count.
- **Command History** searches the recent entries returned by `rtk gain --history --format json`. RTK 1.3.0 returns up to 100. Arguments are omitted. An individual command can increase the output size and show negative savings.
- Press ⌘R in either command to read a fresh report.

## Widget

![RTK Savings Widget showing estimated savings and output reduction](media/rtk-widget.png)

**RTK Savings** shows RTK's estimated savings and the net change in output size. The ring shows the reduction as a fraction of input tokens. If output grows, the widget shows **Increase** without a ring. On a narrow card, scroll to the second metric. Click to open the report or use the action menu for history. **Default Period** controls the widget and the initial view of the command. Raycast refreshes the hidden widget every five minutes.

## Reading the numbers

RTK estimates token counts to measure compression. Actual billing depends on the provider. **Tokens Saved** sums RTK's daily estimates for the selected period and uses RTK's summary for all time. RTK can exclude oversized commands from its totals, so the raw history can include additional rows.

RTK can count a negative saving as zero. **Output Reduction** compares the total input and output directly, including commands that made the output larger. If the two measurements differ, the report also shows the net number of tokens saved or added. A dash means there were no input tokens to compare.

No hooks are installed or changed. The extension executes only the local CLI's JSON reports. Command arguments, paths and report payloads are not written to extension logs. The [RTK icon](https://www.rtk-ai.app/brand/favicon/favicon-512.png) comes from the project website.
