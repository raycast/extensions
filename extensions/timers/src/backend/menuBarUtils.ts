import { Icon } from "@raycast/api";
import { formatTime } from "./formatUtils";
import { Preferences, Stopwatch, Timer } from "./types";

const formatMenuBarTitle = <T extends Timer | Stopwatch>(
  state: T[] | undefined,
  prefs: Preferences,
): string | undefined => {
  const first = state?.[0];
  if (!first) return undefined;

  const time = "timeLeft" in first ? first.timeLeft : first.timeElapsed;
  const display =
    prefs.hideTimerSeconds && "timeLeft" in first && time >= 60 ? `${Math.ceil(time / 60)} min` : formatTime(time);
  return prefs.showTitleInMenuBar ? `${first.name}: ~${display}` : `~${display}`;
};

const formatMenuBarIcon = <T>(state: T[] | undefined, prefs: Preferences, icon: Icon): Icon | undefined => {
  switch (prefs.showMenuBarIconWhen) {
    case "always":
      return icon;
    case "never":
      return undefined;
    case "onlyWhenRunning":
      return state !== undefined && state?.length > 0 ? icon : undefined;
    case "onlyWhenNotRunning":
      return state === undefined || state?.length === 0 ? icon : undefined;
  }
};

export { formatMenuBarTitle, formatMenuBarIcon };
