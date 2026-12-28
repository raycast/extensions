import { createHash } from "node:crypto";
import { isBookmarked } from "./bookmarks";

export type Category = "software" | "system" | "security" | "profiles";
export type Kind = "package" | "macos" | "security-data" | "restart" | "profile";
export type BaseSource = "Install History" | "Restart Log";
export type Source = BaseSource | "Boot Time" | "Profile Log" | "Installed Profiles" | "Profile Comparison";
export type ProfileScope = "Device" | "User";

/** A setting that differs between two reports, without its values. Unknown names in the path are hashed. */
export interface SettingChange {
  payload: string;
  path: string[];
  kind: "changed" | "added" | "removed";
}

export interface ProfileDetails {
  label: string;
  action: "installed" | "removed";
  identifier: string;
  uuid?: string;
  scope: ProfileScope;
  organization?: string;
  installSource?: string;
  previousUuid?: string;
  /** Undefined if not compared, empty if compared without a difference. */
  changes?: SettingChange[];
  /** The two reports between which the comparison saw the change. */
  window?: { from: Date; to: Date };
}

export interface TimelineEvent {
  id: string;
  /** Other IDs under which the same event is known when another source reports it. */
  aliases?: string[];
  /** IDs it may have had, as dates differ by seconds between sources. A bookmark never stores them. */
  nearbyIds?: string[];
  /** The log IDs of similar events. A bookmark with one of them is theirs, whatever dates it also holds. */
  otherIds?: string[];
  date: Date;
  kind: Kind;
  category: Category;
  title: string;
  source: Source;
  version?: string;
  /** The install history itself, or the package version or file name named in install.log. */
  versionSource?: "history" | "package" | "file";
  packageIds: string[];
  process?: string;
  /** The package ID, if the record has exactly one. Records with the same key make up its history. */
  historyKey?: string;
  /** Records with the same key are compared: one package ID, or the same name and set of several IDs. */
  compareKey?: string;
  /** The last earlier time a comparable record exists. No version if the records of that time disagree. */
  previous?: { date: Date; version?: string };
  profile?: ProfileDetails;
}

export type Range = "today" | "yesterday" | "week" | "month";
export type Filter = "all" | Category | "bookmarked";

export function eventId(...parts: (string | undefined)[]): string {
  return createHash("sha1")
    .update(parts.map((part) => part ?? "").join("\u0000"))
    .digest("hex")
    .slice(0, 16);
}

/** Merges identical records, links each one to its predecessor and sorts newest first. */
export function buildTimeline(events: TimelineEvent[]): TimelineEvent[] {
  const unique = [...new Map(events.map((event) => [event.id, event])).values()];
  unique.sort((a, b) => a.date.getTime() - b.date.getTime() || a.id.localeCompare(b.id));
  type Moment = NonNullable<TimelineEvent["previous"]>;
  const seen = new Map<string, { latest: Moment; before?: Moment }>();
  const linked = unique.map((event) => {
    if (!event.compareKey) return event;
    let known = seen.get(event.compareKey);
    if (!known || known.latest.date < event.date) {
      known = { latest: { date: event.date, version: event.version }, before: known?.latest };
      seen.set(event.compareKey, known);
    } else if (known.latest.version !== event.version) {
      // Records of the same moment have no order, so none of their versions can be picked.
      known.latest.version = undefined;
    }
    return known.before ? { ...event, previous: { ...known.before } } : event;
  });
  return linked.reverse();
}

/** Start of the range in local calendar days, so that daylight saving changes do not shift it. */
export function rangeStart(range: Range, now = new Date()): Date {
  const daysBack = { today: 0, yesterday: 1, week: 6, month: 29 }[range];
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysBack);
}

/** Every filter, including bookmarks, stays within the range. */
export function filterEvents(
  events: TimelineEvent[],
  options: { range: Range; filter: Filter; bookmarks: string[][]; now?: Date },
): TimelineEvent[] {
  const { range, filter, bookmarks, now } = options;
  const start = rangeStart(range, now);
  return events.filter(
    (event) =>
      event.date >= start &&
      (filter === "all" || (filter === "bookmarked" ? isBookmarked(event, bookmarks) : event.category === filter)),
  );
}

/** The records of each package within the range, for Show History. */
export function historiesInRange(events: TimelineEvent[], range: Range, now?: Date): Map<string, TimelineEvent[]> {
  const histories = new Map<string, TimelineEvent[]>();
  for (const event of filterEvents(events, { range, filter: "all", bookmarks: [], now })) {
    if (!event.historyKey) continue;
    histories.set(event.historyKey, [...(histories.get(event.historyKey) ?? []), event]);
  }
  return histories;
}

/**
 * The order of two plain dotted numbers, or of two builds of one version such as "6.3.3-1016": -1, 0 or 1.
 * Undefined for anything else, whose order is not certain.
 */
function compareVersions(a: string, b: string): number | undefined {
  const build = /^([^-]+)-(\d+)$/;
  const [first, second] = [build.exec(a), build.exec(b)];
  if (first && second && first[1] === second[1]) return Math.sign(Number(first[2]) - Number(second[2]));
  const numeric = /^\d+(\.\d+)*$/;
  if (!numeric.test(a) || !numeric.test(b)) return undefined;
  const [left, right] = [a.split("."), b.split(".")];
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const order = Math.sign(Number(left[index] ?? 0) - Number(right[index] ?? 0));
    if (order !== 0) return order;
  }
  return 0;
}

export function eventLabel(event: TimelineEvent): string {
  if (event.profile) return event.profile.label;
  if (event.kind === "restart") return "Mac started";
  if (event.kind === "macos") return "macOS update";
  const before = event.previous?.version;
  if (event.kind === "security-data") {
    return event.version && before && event.version !== before ? "Security data updated" : "Security data installed";
  }
  if (!event.previous) return "Installation Recorded";
  if (!event.version || !before) return "Install or Update";
  if (event.version === before) return "Same Version";
  const order = compareVersions(before, event.version);
  if (order === -1) return "Updated";
  return order === 1 ? "Downgraded" : "Version Changed";
}

/** What the record can and cannot tell, for the detail view. */
export function eventNote(event: TimelineEvent): string {
  const note = recordNote(event);
  if (event.versionSource !== "package" && event.versionSource !== "file") return note;
  return `${note} The version comes from the installer, so the app itself may show a different one.`;
}

function profileNote({ source, profile }: TimelineEvent & { profile: ProfileDetails }): string {
  const { action, changes, window } = profile;
  const between = window && `between the reports of ${formatDate(window.from)} and ${formatDate(window.to)}`;
  if (action === "removed") {
    return source === "Profile Comparison"
      ? `The profile went missing ${between}. The time shown is when this was noticed.`
      : "The profile log records that the profile was removed.";
  }
  if (changes) {
    const result =
      changes.length > 0 ? "Values are never shown, and unknown setting names are hidden." : "No setting differs.";
    return `Settings were compared ${between}. ${result}`;
  }
  return "A record of a profile installation. Its settings were not compared.";
}

/** Short paths leave out the wrappers of managed preferences, unless two settings would then look alike. */
export function settingNames(changes: SettingChange[]): string[] {
  const wrappers = /^(PayloadContent|Forced|Set-Once|mcx_preference_settings|\d+)$/;
  // Numbered as they appear, so that different hidden names stay apart without showing a hash.
  const hidden = new Map<string, string>();
  const readable = (part: string) => {
    if (!/^#[0-9a-f]{64}$/.test(part)) return part;
    if (!hidden.has(part)) hidden.set(part, `hidden name ${hidden.size + 1}`);
    return hidden.get(part)!;
  };
  const paths = changes.map(({ path }) => path.map(readable));
  const short = changes.map(({ payload }, i) => paths[i].filter((part) => !wrappers.test(part)).join(" › ") || payload);
  return changes.map(({ payload }, index) =>
    short.indexOf(short[index]) === short.lastIndexOf(short[index])
      ? short[index]
      : [payload, ...paths[index]].join(" › "),
  );
}

function recordNote(event: TimelineEvent): string {
  if (event.profile) return profileNote({ ...event, profile: event.profile });
  if (event.source === "Boot Time")
    return "macOS reports when the Mac last started, not why. Earlier restarts are missing.";
  if (event.kind === "restart") return "The restart log records when the Mac started, not why.";
  const earlier = "The earlier version is the one last recorded, which need not be the one installed just before.";
  const record = "A record of an installation. It does not show whether the software is still installed.";
  if (event.kind !== "package") return versionText(event)?.includes("→") ? earlier : record;

  const { version, previous } = event;
  if (!previous) {
    const missing = version ? "" : " This record has no version.";
    return `No earlier record to compare with, which does not make this the first installation.${missing} It does not show whether the software is still installed.`;
  }
  if (!version || !previous.version) {
    const missing = version
      ? "There is an earlier record, but no single version for that time."
      : previous.version
        ? "There is an earlier record, but this one has no version."
        : "There is an earlier record, but neither time has a version to compare.";
    return `${missing} Whether this installation changed the version is unknown.`;
  }
  return eventLabel(event) === "Version Changed" ? `${earlier} Which of the two is newer is unclear.` : earlier;
}

/** "4.1 → 4.2" when both versions are on record, otherwise the current one, if any. */
export function versionText(event: TimelineEvent): string | undefined {
  const before = event.previous?.version;
  if (!event.version) return undefined;
  return before && before !== event.version ? `${before} → ${event.version}` : event.version;
}

export function formatDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${formatTime(date)}`;
}

export function formatTime(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export function dayTitle(date: Date, now = new Date()): string {
  const long = date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  if (date >= rangeStart("today", now)) return `Today, ${long}`;
  if (date >= rangeStart("yesterday", now)) return `Yesterday, ${long}`;
  return long;
}

export const settingsChanged = (count: number) => `${count} ${count === 1 ? "setting" : "settings"} changed`;

/** One line for a support ticket. */
export function summary(event: TimelineEvent): string {
  const version = versionText(event);
  // macOS titles already carry the version.
  const what = event.kind === "macos" || !version ? event.title : `${event.title} ${version}`;
  const source = event.process ? `${event.source} (${event.process})` : event.source;
  const count = event.profile?.changes?.length;
  const settings = count ? ` · ${settingsChanged(count)}` : "";
  return `${formatDate(event.date)} · ${eventLabel(event)}${event.kind === "restart" ? "" : `: ${what}`}${settings} · Source: ${source}`;
}

/** Words the search field matches besides the title, including the parts of package identifiers. */
export function keywords(event: TimelineEvent): string[] {
  const ids = event.packageIds.flatMap((id) => [id, ...id.split(/[._-]/)]);
  const { identifier = "", organization = "", installSource = "" } = event.profile ?? {};
  const profile = [identifier, ...identifier.split(/[._-]/), organization, ...organization.split(" "), installSource];
  const words = [...eventLabel(event).split(" "), ...ids, ...profile, event.version ?? "", event.process ?? ""];
  return [...new Set(words)].filter(Boolean);
}
