import { createHash } from "node:crypto";

export type Settings = { loop: "disabled" | "loop" | "loop_one"; shuffle: boolean; auto_radio: boolean };
export type Volume = {
  type: "number" | "db" | "incremental" | string;
  min?: number;
  max?: number;
  value?: number;
  // Set by the user in Roon, inside the range of the device.
  hard_limit_min?: number;
  hard_limit_max?: number;
  is_muted?: boolean;
};
export type Output = { output_id: string; display_name: string; volume?: Volume };
export type Zone = {
  zone_id: string;
  display_name: string;
  state: "playing" | "paused" | "loading" | "stopped";
  outputs?: Output[];
  settings?: Settings;
  is_seek_allowed?: boolean;
  is_next_allowed?: boolean;
  is_previous_allowed?: boolean;
  is_play_allowed?: boolean;
  is_pause_allowed?: boolean;
  // Counts the item that plays.
  queue_items_remaining?: number;
  // Of the whole queue, with what is left of the track that plays. The library keeps this current as well.
  queue_time_remaining?: number;
  now_playing?: {
    image_key?: string;
    length?: number;
    // The Roon library keeps this current on the same object, without a zone update.
    seek_position?: number;
    three_line: { line1: string; line2?: string; line3?: string };
  };
};
export type QueueItem = {
  queue_item_id: number;
  length?: number;
  image_key?: string;
  three_line: { line1: string; line2?: string; line3?: string };
};
// How much of the queue Roon is asked for.
export const QUEUE_LIMIT = 100;
export type QueueUpdate = {
  items?: QueueItem[];
  changes?: { operation: "insert" | "remove"; index: number; count?: number; items?: QueueItem[] }[];
};

export function applyQueue(queue: QueueItem[], update: QueueUpdate): QueueItem[] {
  if (update.items) return update.items;
  const next = [...queue];
  for (const change of update.changes ?? []) {
    if (change.operation === "remove") next.splice(change.index, change.count ?? 1);
    else next.splice(change.index, 0, ...(change.items ?? []));
  }
  return next;
}

// A track that is still loading counts, because Roon pauses it like one that plays.
export const isPlaying = (zone?: Zone) => zone?.state === "playing" || zone?.state === "loading";

// Pausing is always tried, because Roon does not allow it for live radio but stops the station instead.
export const canPlay = (zone: Zone) => isPlaying(zone) || zone.is_play_allowed !== false;

// A zone as it is saved. Grouping outputs gives the zone another id and another name, such as "Study + 1", so it is
// found again by its first output. The name is for messages, and for what has nothing else: a zone that the AI names, or
// one that an early version saved.
// Quicklinks hold this too, so fields can only be added.
export type SavedZone = { name: string; output?: string };
export const savedZone = ({ display_name: name, outputs }: Zone): SavedZone => ({
  name,
  output: outputs?.[0]?.output_id,
});

// The zone used last, when it was last in use, and the zones that played at the time.
export type RecentZone = SavedZone & { at?: number; playing?: string[] };
const playingIds = (zones: Zone[]) => zones.filter(isPlaying).map(({ zone_id }) => zone_id);
export const recentZone = (zone: Zone, zones: Zone[]): RecentZone => ({
  ...savedZone(zone),
  at: Date.now(),
  playing: playingIds(zones),
});

// Keeps that true while the zones change. A zone is in use as long as it plays. After that, another zone that stops is
// taken off the list, so that it counts as new music when it starts again.
export function followRecent(recent: RecentZone, zones: Zone[], now = Date.now()): RecentZone {
  const zone = findZone(zones, recent);
  if (!zone) return recent;
  const before = recent.playing ?? [];
  const ids = playingIds(zones);
  const playing = isPlaying(zone) ? ids : before.filter((id) => ids.includes(id));
  const at = isPlaying(zone) || before.includes(zone.zone_id) ? now : (recent.at ?? 0);
  // Once a minute is enough for a zone that just goes on playing.
  if (playing.join() === before.join() && at - (recent.at ?? 0) < 60_000) return recent;
  return { ...recent, playing, at };
}

const plainName = (name: string) => name.trim().toLowerCase();
export function findZone(zones: Zone[], saved?: SavedZone): Zone | undefined {
  if (!saved) return undefined;
  // While this output is off, another room can have its name.
  if (saved.output) return zones.find(({ outputs }) => outputs?.some(({ output_id: id }) => id === saved.output));
  const named = zones.filter((zone) => plainName(zone.display_name) === plainName(saved.name));
  // Two zones may have the same name, which then does not tell which one is meant.
  return named.length === 1 ? named[0] : undefined;
}

// How long music in another room that played already does not take over from the zone used last.
const HOLD_MS = 60 * 60_000;
export const isHeld = (recent?: RecentZone, now = Date.now()) => now - (recent?.at ?? 0) < HOLD_MS;

// Music in the wrong room is worse than no music. A chosen zone is never swapped for another one. Without a choice, the
// zone used last stays the current one while it plays, and also after a pause, until music starts somewhere else. It
// stays when its queue has ended. If it is gone, no other zone takes its place until one plays.
export function pickZone(zones: Zone[], chosen?: SavedZone, recent?: RecentZone, now = Date.now()): Zone | undefined {
  if (chosen) return findZone(zones, chosen);
  const last = findZone(zones, recent);
  if (last && isPlaying(last)) return last;
  const others = (last && isHeld(recent, now) && recent?.playing) || [];
  const playing = zones.find((zone) => isPlaying(zone) && !others.includes(zone.zone_id));
  // A name that an earlier version saved alone may just be out of date.
  if (playing || last || recent?.output) return playing ?? last;
  const candidates = zones.length === 1 ? zones : zones.filter((zone) => zone.now_playing);
  return candidates.length === 1 ? candidates[0] : undefined;
}

// Why there is no zone to control.
export function noZone(zones: Zone[], chosen?: SavedZone): string {
  if (chosen) return `Zone "${chosen.name}" not found`;
  return zones.length ? "Choose a zone with Select Zone first" : "Roon has no zones right now";
}

// Thrown instead of playing the wrong music or in the wrong room. The reason is for what to suggest next.
export class Refusal extends Error {
  reason: "missing" | "several" | "cover" | "zone";

  constructor(reason: Refusal["reason"], message: string) {
    super(message);
    this.reason = reason;
  }
}

// Classical titles often read "Work: Composer: Work: Movement", which pushes the movement off the card.
export function shortTitle(title: string): string {
  const parts = title.split(": ");
  const repeat = parts.map((part) => part.toLowerCase()).lastIndexOf(parts[0].toLowerCase());
  return parts.slice(repeat).join(": ");
}

// "Work: Movement" becomes two parts, so the card can tell them apart.
export function splitTitle(title: string): [string, string | undefined] {
  const [work, ...movement] = shortTitle(title).split(": ");
  return [work, movement.join(": ") || undefined];
}

// The zone and the queue arrive separately, so the playing track is looked up instead of taken to be the first one.
// Roon may also queue a classical work as one item, which has a title of its own and the length of all movements.
export function upNext(
  queue: QueueItem[],
  { now_playing: playing, queue_items_remaining: left = 0 }: Zone,
  max: number,
) {
  const found = queue.findIndex((item) => item.three_line.line1 === playing?.three_line.line1);
  const first = queue[0]?.length ?? 0;
  // Live radio has no length, and the queue does not play after it.
  const track = playing?.length || Infinity;
  // The queue moves on before the zone does, and its new first item is not the work that this track belongs to. One that
  // is cut off at the limit keeps its length, so it does not tell whether it has moved on.
  const isInStep = queue.length < QUEUE_LIMIT && queue.length === left;
  if (found < 0 && (first < track || !isInStep)) return [];
  // Only a queue that is behind has the playing track further down. Otherwise that is the same title once more.
  if (found > 0 && queue.length <= left) return [];
  const start = Math.max(found, 0) + 1;
  // Roon does not tell which movements are left, so the next item is not what plays right after this one.
  const label = found < 0 && first > track ? "After This Work" : "Up Next";
  return queue.slice(start, start + max).map(({ queue_item_id: id, length, three_line: { line1 } }, index) => {
    const [work, movement] = splitTitle(line1);
    const [previousWork] = splitTitle(queue[start + index - 1].three_line.line1);
    const title = movement && work === previousWork ? movement : shortTitle(line1);
    return { id, label: index ? "Then" : label, title, length };
  });
}

// Raycast filters by title only, unless told otherwise, and misses a word in quotes such as "Emperor".
export const keywords = (lines: (string | undefined)[]) => {
  const text = lines.filter(Boolean).join(" ");
  return [...new Set([...text.split(/\s+/), ...text.split(/[^\p{L}\p{M}\p{N}]+/u)])].filter(Boolean);
};

// Raycast mixes up the actions of menu items that look the same, so a repeated title gets its position.
export const distinct = (titles: string[]) =>
  titles.map((title, index) => (titles.indexOf(title) < index ? `${index + 1}. ${title}` : title));

export const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

// For a title inside a message, which ends after a whole word.
export function shorten(title: string, max = 32): string {
  const end = title.slice(0, max).lastIndexOf(" ");
  if (title.length <= max || end < 1) return cut(title, max);
  // A part in brackets is left out as a whole.
  const words = title.slice(0, end).replace(/\s+[([][^)\]]*$/, "");
  // "in C…" would be another key than "in C Minor".
  const whole = words.replace(/ (in( [A-G]([ -](flat|sharp))?)?|no\.|op\.)$/i, "");
  return `${whole.replace(/[\s,:;/&([–—-]+$/, "")}…`;
}

// For the narrow menu bar. The work gives way first, since the movement is what changes from track to track.
export function menuTitle(title: string, max = 40): string {
  const [work, movement] = splitTitle(title);
  if (!movement) return cut(work, max);
  const end = cut(movement, Math.ceil(max / 2));
  return `${cut(work, max - end.length - 2)}: ${end}`;
}

export function emptyState(
  zones: Zone[] | undefined,
  zone: Zone | undefined,
  chosen?: SavedZone,
): { title: string; subtitle?: string } {
  if (!zones) return { title: "Not connected to Roon", subtitle: "Press Enter to connect" };
  if (zone) return { title: "Nothing playing", subtitle: chosen && zone.display_name };
  if (!chosen) return { title: "Nothing playing", subtitle: noZone(zones) };
  const names = zones.map(({ display_name }) => display_name).join(", ");
  return { title: noZone(zones, chosen), subtitle: names ? `Available: ${names}` : noZone(zones) };
}

export type LastSeen = { zones: Zone[]; at: number };

const KEEP_MS = 5 * 60_000;

// How much longer the last known track may stand in for a lost connection.
export const remaining = (last: LastSeen | undefined, now: number) => (last ? Math.max(0, last.at + KEEP_MS - now) : 0);

export const REPEAT_LABELS = { disabled: "Off", loop: "Queue", loop_one: "Track" };
const REPEAT = ["disabled", "loop", "loop_one"] as const;
export const nextRepeat = (loop: Settings["loop"]) => REPEAT[(REPEAT.indexOf(loop) + 1) % REPEAT.length];

// Outputs use different scales, so a level is checked against each output's own range.
export function checkVolume(output: Output, input: string): number {
  const { volume, display_name: name } = output;
  if (!volume) throw new Error(`${name} has a fixed volume`);
  if (volume.type === "incremental" || volume.min === undefined || volume.max === undefined) {
    throw new Error(`${name} only supports volume up and down`);
  }
  const min = Math.max(volume.min, volume.hard_limit_min ?? volume.min);
  const max = Math.min(volume.max, volume.hard_limit_max ?? volume.max);
  const value = input.trim() === "" ? NaN : Number(input);
  if (!(value >= min && value <= max)) throw new Error(`${name} takes a level from ${min} to ${max}`);
  return value;
}

export function formatTime(time: number): string {
  const seconds = Math.max(0, time);
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.floor(seconds % 60)];
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

export function progressBar(position: number, length: number, width = 16): string {
  const played = Math.round(Math.max(0, Math.min(position / length, 1)) * (width - 1));
  return `${"━".repeat(played)}●${"─".repeat(width - 1 - played)}`;
}

// Titles are plain text, so characters with a meaning in Markdown are escaped. Not with a backslash, because Raycast
// reads \(Live\) as a formula.
export const escapeMarkdown = (text: string) =>
  text.replace(/[\\`*_{}[\]()#+\-.!|<>~&$]/g, (character) => `&#${character.charCodeAt(0)};`);

export function volumeLabel({ volume }: Output): string {
  if (!volume) return "Fixed";
  if (volume.is_muted) return "Muted";
  if (volume.value === undefined) return "Up and down only";
  return volume.type === "db" ? `${volume.value} dB` : String(volume.value);
}

// A zone in words, for the AI. The outputs tell which rooms a group such as "Study + 1" plays in.
export type ZoneInWords = {
  id: string;
  name: string;
  isCurrent: boolean;
  state: Zone["state"];
  title?: string;
  artists?: string;
  album?: string;
  outputs: { name: string; volume: string }[];
};
// Made from the devices of a zone, their names and the scale and limits of each. So it is another id as soon as another
// device has the name, or a level means something else.
export function zoneIdOf({ display_name: name, outputs = [] }: Zone) {
  const devices = outputs.map(({ output_id: id, display_name, volume: v }) =>
    JSON.stringify([id, display_name, v?.type, v?.min, v?.max, v?.hard_limit_min, v?.hard_limit_max]),
  );
  return createHash("sha256")
    .update([name, ...devices.sort()].join("\n"))
    .digest("hex")
    .slice(0, 8);
}

export function describeZone(zone: Zone, isCurrent: boolean): ZoneInWords {
  const { line1: title, line2: artists, line3: album } = zone.now_playing?.three_line ?? {};
  const outputs = (zone.outputs ?? []).map((output) => ({ name: output.display_name, volume: volumeLabel(output) }));
  const { display_name: name, state } = zone;
  return { id: zoneIdOf(zone), name, isCurrent, state, title, artists, album, outputs };
}
