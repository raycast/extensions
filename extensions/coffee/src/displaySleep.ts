import { spawn } from "node:child_process";
import { ACTIVE_ASSERTIONS, OWNER_CHECK, SAMPLE_IDLE } from "./screenSaver";

// Coffee's own caffeinate -d is the one display assertion the watcher may override.
export const DISPLAY_SLEEP_DECISION = `ObjC.import("CoreGraphics");
ObjC.import("IOKit");
${ACTIVE_ASSERTIONS}
function run(argv) {
  const session = ObjC.castRefToObject($.CGSessionCopyCurrentDictionary());
  const flag = (key) => !session.isNil() && Boolean(ObjC.unwrap(session.objectForKey(key)));
  if (!flag("kCGSSessionOnConsoleKey") || !flag("CGSSessionScreenIsLocked")) return "unlocked";
  const byPid = Ref();
  if ($.IOPMCopyAssertionsByProcess(byPid) !== 0) throw new Error("Cannot read power assertions");
  const keepsDisplayOn = (type) => type === "PreventUserIdleDisplaySleep" || type === "NoDisplaySleepAssertion";
  const assertions = activeAssertions(ObjC.castRefToObject(byPid[0]));
  return assertions.some((a) => a.pid !== Number(argv[0]) && keepsDisplayOn(a.type)) ? "wait" : "sleep";
}`;

// macOS doesn't turn the display off while any app prevents display sleep, including Coffee's caffeinate -d.
// The display is turned off again after each further delay without input, in case something woke it.
export const DISPLAY_SLEEP_WATCHER = `pid=$1 started=$2 uid=$(id -u) unknown=0 last=0 off=0 unlocked=
${OWNER_CHECK}
${SAMPLE_IDLE}
# The current power source's display sleep delay, which System Settings > Lock Screen sets. 0 is Never.
read_limit() {
  value=$(pmset -g | awk '$1 == "displaysleep" { print $2; exit }')
  case $value in "" | *[!0-9]*) return 1 ;; esac
  limit=$((value * 60))
}
while :; do
  owner
  case $? in 0) unknown=0 ;; 1) unknown=$((unknown + 1)) ;; *) break ;; esac
  [ $unknown -ge 20 ] && break
  delay=15
  if [ $unknown = 0 ] && read_limit && [ $limit -gt 0 ] && sample_idle; then
    # HIDIdleTime only falls on input.
    [ "$idle" -lt "$last" ] && off=0 unlocked=
    last=$idle
    due=$((off + limit * 1000))
    # Without input, an unlocked screen only locks once the screen saver runs, or rarely through an app or a script, so it's asked again after each further delay.
    if [ -n "$unlocked" ] && [ "$idle" -ge $due ]; then
      pgrep -q -x -u "$uid" ScreenSaverEngine
      [ $? = 1 ] && due=$((unlocked + limit * 1000))
    fi
    if [ "$idle" -lt $due ]; then
      left=$(((due - idle + 999) / 1000))
      [ $left -lt $delay ] && delay=$left
    else
      case $(osascript -l JavaScript -e "$COFFEE_DECISION" "$pid" 2>/dev/null) in
        sleep) kill -0 "$pid" 2>/dev/null && pmset displaysleepnow && off=$idle ;;
        unlocked) unlocked=$idle ;;
      esac
    fi
  fi
  sleep "$delay"
done`;

/** Turn the display off while the screen is locked, for as long as this caffeinate process runs. Never throws. */
export function startDisplaySleepWatcher({ pid, createdAt }: { pid: number; createdAt: string }) {
  const report = (error: unknown) => console.error("Cannot watch for the locked screen:", error);
  try {
    const watcher = spawn("/bin/sh", ["-c", DISPLAY_SLEEP_WATCHER, "coffee-display-sleep", String(pid), createdAt], {
      detached: true,
      stdio: "ignore",
      env: {
        ...process.env,
        PATH: "/usr/bin:/bin:/usr/sbin:/sbin",
        // createdAt comes from ps in this locale and time zone.
        LC_ALL: "C",
        TZ: "UTC",
        COFFEE_DECISION: DISPLAY_SLEEP_DECISION,
      },
    });
    watcher.once("error", report);
    watcher.unref();
  } catch (error) {
    // Coffee's session is already running and recorded, so a failed watcher only keeps the display on.
    report(error);
  }
}
