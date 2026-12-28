import { eventId, ProfileDetails, ProfileScope, TimelineEvent } from "./events";
import type { ProfileChange } from "./profileChanges";
import { DatedEntry, profileKey } from "./profileLog";
import type { InstalledProfile } from "./profiles";

/** The log has whole seconds, and so has the report. */
const MATCH_TOLERANCE = 2000;
/** By how many seconds the report's installation date may differ from the log's. */
const OFFSET_SECONDS = [-3, -2, -1, 1, 2, 3];

type ProfileEvent = TimelineEvent & { profile: ProfileDetails };

function profileEvent(
  id: string,
  date: Date,
  title: string,
  source: TimelineEvent["source"],
  profile: Omit<ProfileDetails, "label">,
): ProfileEvent {
  return {
    id,
    date,
    kind: "profile",
    category: "profiles",
    title,
    source,
    packageIds: [],
    historyKey: `profile ${profileKey(profile)}`,
    profile: { ...profile, label: "" },
  };
}

const installedId = (scope: ProfileScope, identifier: string, uuid: string, date: Date) =>
  eventId("profile-installed", scope, identifier, uuid, date.toISOString());

const distance = (a: Date, b: Date) => Math.abs(a.getTime() - b.getTime());

/** Of two equally close ones the later, as the report only knows the last installation. */
const closest = (events: ProfileEvent[], date: Date): ProfileEvent | undefined =>
  [...events].sort((a, b) => distance(a.date, date) - distance(b.date, date) || b.date.getTime() - a.date.getTime())[0];

const hasId = (event: ProfileEvent, id: string) => event.id === id || Boolean(event.aliases?.includes(id));

function addAlias(event: ProfileEvent, id: string): void {
  if (!hasId(event, id)) event.aliases = [...(event.aliases ?? []), id];
}

/** The ID that entries had before the scope was part of it. */
const formerId = ({ time, action, identifier, uuid }: DatedEntry) => eventId("profile", time, action, identifier, uuid);

/** One event per log entry, installation without one and removal only the comparison saw. */
export function buildProfileEvents(
  entries: DatedEntry[],
  installed: InstalledProfile[],
  changes: ProfileChange[],
): TimelineEvent[] {
  const organizations = new Map(installed.map((profile) => [profileKey(profile), profile.organization]));
  const entryScopes = new Map<string, Set<ProfileScope>>();
  for (const entry of entries) {
    entryScopes.set(formerId(entry), (entryScopes.get(formerId(entry)) ?? new Set()).add(entry.scope));
  }
  // What only an entry of the log has, unlike the IDs made from a date.
  const logIds = new Map<ProfileEvent, string[]>();
  const logged = entries.map((entry) => {
    const { scope, identifier, uuid, action, installSource, date } = entry;
    const event = profileEvent(
      eventId("profile", entry.time, action, scope, identifier, uuid),
      date,
      entry.name,
      "Profile Log",
      { identifier, uuid, scope, action, installSource, organization: organizations.get(profileKey(entry)) },
    );
    // A former ID that the computer and the user share says nothing about which of the two was meant.
    if (entryScopes.get(formerId(entry))!.size === 1) addAlias(event, formerId(entry));
    logIds.set(event, [event.id, ...(event.aliases ?? [])]);
    // The ID this installation has without the log, if the report has the same second.
    if (action === "installed") addAlias(event, installedId(scope, identifier, uuid, date));
    return event;
  });
  // Identical log lines are one event.
  const events = [...new Map(logged.map((event) => [event.id, event])).values()];
  const find = (profile: InstalledProfile | ProfileChange, action: ProfileDetails["action"]) =>
    events.filter(
      (event) =>
        event.profile.action === action &&
        event.profile.uuid === profile.uuid &&
        profileKey(event.profile) === profileKey(profile),
    );

  // Events that already have the date of a report are not open to another one.
  const reported = new Set(
    [...installed, ...changes.filter((change) => change.kind !== "removed")].map((item) =>
      installedId(item.scope, item.identifier, item.uuid, new Date(item.installDate)),
    ),
  );
  const taken = new Set(events.filter((event) => [event.id, ...(event.aliases ?? [])].some((id) => reported.has(id))));
  /** The installation a report dates: the one that has this date, otherwise the closest one without any. */
  const installation = (profile: InstalledProfile | ProfileChange, date: Date) => {
    const id = installedId(profile.scope, profile.identifier, profile.uuid, date);
    const candidates = find(profile, "installed");
    const event =
      candidates.find((candidate) => hasId(candidate, id)) ??
      closest(
        candidates.filter((candidate) => !taken.has(candidate) && distance(candidate.date, date) <= MATCH_TOLERANCE),
        date,
      );
    if (event) {
      addAlias(event, id);
      taken.add(event);
    }
    return event;
  };

  for (const profile of installed) {
    const { scope, identifier, uuid, installDate, organization, installSource } = profile;
    if (installation(profile, installDate)) continue;
    const id = installedId(scope, identifier, uuid, installDate);
    const event = profileEvent(id, installDate, profile.name, "Installed Profiles", {
      identifier,
      uuid,
      scope,
      action: "installed",
      organization,
      installSource,
    });
    events.push(event);
    taken.add(event);
  }

  // Each removal in the log stands for one removal the comparison saw.
  const removals = new Set<ProfileEvent>();
  const removal = (change: ProfileChange, from: Date, to: Date) => {
    const candidates = find(change, "removed").filter(
      (event) =>
        !removals.has(event) &&
        event.date.getTime() >= from.getTime() - MATCH_TOLERANCE &&
        event.date.getTime() <= to.getTime() + MATCH_TOLERANCE,
    );
    const event = closest(candidates, to);
    if (event) removals.add(event);
    return event;
  };

  for (const change of changes) {
    const { scope, identifier, uuid, name, organization, installSource } = change;
    const window = { from: new Date(change.from), to: new Date(change.to) };
    const action = change.kind === "removed" ? "removed" : "installed";
    const date = change.kind === "removed" ? window.to : new Date(change.installDate);
    let event = change.kind === "removed" ? removal(change, window.from, window.to) : installation(change, date);
    if (!event) {
      // The same ID as from the report, so that a bookmark survives the next installation.
      const id = action === "removed" ? change.id : installedId(scope, identifier, uuid, date);
      event = profileEvent(id, date, name, "Profile Comparison", {
        identifier,
        uuid,
        scope,
        action,
        organization,
        installSource,
      });
      events.push(event);
      (action === "removed" ? removals : taken).add(event);
    }
    event.profile.organization ??= organization;
    if (change.kind === "added") continue;
    // A removal from the log is the one the comparison would show without it.
    if (change.kind === "removed") addAlias(event, change.id);
    event.profile.window = window;
    event.profile.changes = change.settings;
    event.profile.previousUuid = change.previousUuid;
  }

  addNearbyIds(events, logIds);
  addLabels(events);
  return events;
}

/**
 * A bookmark set without the log has the report's date, which may be some seconds off the log's. Each such
 * ID goes to the one installation closest to it, and to none if two are equally close.
 */
function addNearbyIds(events: ProfileEvent[], logIds: ReadonlyMap<ProfileEvent, string[]>): void {
  const installations = new Map<string, ProfileEvent[]>();
  for (const event of events) {
    const { action, uuid } = event.profile;
    if (action !== "installed") continue;
    const key = JSON.stringify([profileKey(event.profile), uuid]);
    installations.set(key, [...(installations.get(key) ?? []), event]);
  }
  for (const similar of installations.values()) {
    const exact = new Set(similar.flatMap((event) => [event.id, ...(event.aliases ?? [])]));
    for (const event of similar) {
      const { scope, identifier, uuid = "" } = event.profile;
      const others = similar.filter((other) => other !== event);
      event.nearbyIds = OFFSET_SECONDS.map((seconds) => new Date(event.date.getTime() + seconds * 1000))
        .filter((date) => others.every((other) => distance(other.date, date) > distance(event.date, date)))
        .map((date) => installedId(scope, identifier, uuid, date))
        .filter((id) => !exact.has(id));
      event.otherIds = others.flatMap((other) => logIds.get(other) ?? []);
    }
  }
}

function addLabels(events: ProfileEvent[]): void {
  // The UUID of the last installation since the last removal.
  const installed = new Map<string, string>();
  for (const { profile } of [...events].sort((a, b) => a.date.getTime() - b.date.getTime())) {
    const key = profileKey(profile);
    if (profile.action === "removed") {
      profile.label = "Profile Removed";
      installed.delete(key);
      continue;
    }
    const before = profile.previousUuid ?? installed.get(key);
    const changed = (profile.changes?.length ?? 0) > 0;
    if (changed || (before !== undefined && before !== profile.uuid)) profile.label = "Profile Updated";
    else if (before === undefined) profile.label = "Profile Installed";
    else profile.label = profile.changes ? "Profile Reinstalled" : "Profile Reinstalled or Updated";
    installed.set(key, profile.uuid ?? "");
  }
}
