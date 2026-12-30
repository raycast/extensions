import { getPreferenceValues } from "@raycast/api";
import { homedir } from "node:os";
import { helperIn } from "./helper";

/** Where Brello.app is: the app chosen in the preferences, else the Applications folder. */
export function appPath(): string {
  const { brelloApp } = getPreferenceValues<Preferences>();
  return (brelloApp?.path || "/Applications/Brello.app").replace(/\/$/, "");
}

/** Brello's helper inside the app, or a "missing" problem. */
export function helper(): string {
  return helperIn(appPath());
}

/** A path with the home folder written as ~, for showing. */
export function tidyPath(path: string): string {
  const home = homedir();
  return path.startsWith(home + "/") ? "~" + path.slice(home.length) : path;
}

/** "1.2 GB", as Finder writes sizes. */
export function size(bytes: number): string {
  if (bytes < 1000) return `${bytes} bytes`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = -1;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return `${value >= 100 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

/** A date as "Today at 9:41 AM", "Yesterday" or "Dec 3", in the Mac's own way of writing them. */
export function when(iso?: string): string | undefined {
  if (!iso) return undefined;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return undefined;
  const now = new Date();
  const days = Math.round(
    (new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() -
      new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()) /
      86_400_000,
  );
  const time = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (days === 0) return `Today at ${time}`;
  if (days === 1) return `Yesterday at ${time}`;
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}
