import {
  eventLabel,
  eventNote,
  formatDate,
  SettingChange,
  settingNames,
  settingsChanged,
  TimelineEvent,
} from "./events";

const MAX_SETTINGS = 30;

const SETTING_KINDS: Record<SettingChange["kind"], string> = {
  added: "Added",
  removed: "Removed",
  changed: "Changed",
};

export const escapeMarkdown = (text: string) => text.replace(/([\\`*_[\]<>#|~])/g, "\\$1").replace(/\s+/g, " ");

/** The version for a list row. A long one would crowd out the time and a cut one would mislead, so it is left out. */
export function listVersion({ kind, version }: TimelineEvent): string | undefined {
  // macOS titles already carry the version.
  if (kind === "macos" || !version) return undefined;
  // Up to 7 digits and dots, or up to 6 characters with a short lowercase suffix.
  return /^([\d.]{1,7}|\d[\da-z.-]{0,5})$/.test(version) ? version : undefined;
}

function settingsTable(changes: SettingChange[]): string {
  const names = settingNames(changes);
  const rows = changes
    .slice(0, MAX_SETTINGS)
    .map((change, index) => `| ${escapeMarkdown(names[index])} | ${SETTING_KINDS[change.kind]} |`);
  const more = changes.length - rows.length;
  return `| Setting | Change |\n| --- | --- |\n${rows.join("\n")}${more > 0 ? `\n\n…and ${more} more` : ""}`;
}

/**
 * The whole detail of a profile with changed settings, as one scrollable text with the table first, as native
 * metadata below it would cut the table off. Undefined if no setting is known to have changed.
 */
export function comparisonMarkdown(event: TimelineEvent): string | undefined {
  const { profile } = event;
  if (!profile?.changes?.length) return undefined;
  const details = [
    ["Time", formatDate(event.date)],
    ["Source", event.source],
    ["Scope", profile.scope],
    ["Organization", profile.organization],
    ["Install Source", profile.installSource],
    ["Profile ID", profile.identifier],
    ["UUID", profile.uuid],
  ].flatMap(([label, value]) => (value ? [`- **${label}:** ${escapeMarkdown(value)}`] : []));
  return [
    `## ${escapeMarkdown(event.title)}`,
    `${eventLabel(event)} · ${settingsChanged(profile.changes.length)}`,
    settingsTable(profile.changes),
    eventNote(event),
    details.join("\n"),
  ].join("\n\n");
}
