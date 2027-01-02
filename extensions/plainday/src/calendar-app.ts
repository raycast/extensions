import { runAppleScript, showFailureToast } from "@raycast/utils";

/** Open Calendar.app's day view on `d`. Sets day 1 first so month changes never overflow. */
export async function showDayInCalendar(d: Date): Promise<void> {
  const script = `on run argv
  tell application "Calendar"
    activate
    set t to current date
    set day of t to 1
    set year of t to (item 1 of argv) as integer
    set month of t to (item 2 of argv) as integer
    set day of t to (item 3 of argv) as integer
    switch view to day view
    view calendar at t
  end tell
end run`;
  try {
    // Calendar can take a while to open
    await runAppleScript(script, [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(String), { timeout: 30000 });
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't show the day in Calendar" });
  }
}
