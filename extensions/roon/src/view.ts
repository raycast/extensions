export type Settings = { loop: "disabled" | "loop" | "loop_one"; shuffle: boolean; auto_radio: boolean };
export type Volume = {
  type: "number" | "db" | "incremental" | string;
  min?: number;
  max?: number;
  value?: number;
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

// A named zone is never swapped for another one, so controls cannot land in the wrong room. Without a name, and with
// nothing playing, the recent zone stays, so that music which has just been paused can be resumed.
export function pickZone(zones: Zone[], preferred?: string, recent?: string): Zone | undefined {
  const name = preferred?.trim().toLowerCase();
  if (name) return zones.find((zone) => zone.display_name.toLowerCase() === name);
  const active = zones.filter((zone) => zone.now_playing);
  return active.find(isPlaying) ?? active.find((zone) => zone.display_name === recent) ?? active[0];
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
export function upNext(queue: QueueItem[], playing: NonNullable<Zone["now_playing"]>, max: number) {
  const found = queue.findIndex((item) => item.three_line.line1 === playing.three_line.line1);
  const first = queue[0]?.length ?? 0;
  // Live radio has no length, and the queue does not play after it.
  const track = playing.length || Infinity;
  if (found < 0 && first < track) return [];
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

export const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

// For the narrow menu bar. The work gives way first, since the movement is what changes from track to track.
export function menuTitle(title: string, max = 40): string {
  const [work, movement] = splitTitle(title);
  if (!movement) return cut(work, max);
  const end = cut(movement, Math.ceil(max / 2));
  return `${cut(work, max - end.length - 2)}: ${end}`;
}

export function emptyState(zones: Zone[] | undefined, preferred?: string): { title: string; subtitle?: string } {
  if (!zones) return { title: "Not connected to Roon", subtitle: "Press Enter to connect" };
  const name = preferred?.trim();
  if (name && !pickZone(zones, name)) {
    const names = zones.map((zone) => zone.display_name).join(", ");
    return {
      title: `Zone "${name}" not found`,
      subtitle: names ? `Available: ${names}` : "Roon has no zones right now",
    };
  }
  return { title: "Nothing playing", subtitle: name };
}

export type LastSeen = { zones: Zone[]; at: number };

const KEEP_MS = 5 * 60_000;

// How much longer the last known track may stand in for a lost connection.
export const remaining = (last: LastSeen | undefined, now: number) => (last ? Math.max(0, last.at + KEEP_MS - now) : 0);

// Where to start new music. With several idle zones there is no safe guess.
export const targetZone = (zones: Zone[], preferred?: string, recent?: string) =>
  pickZone(zones, preferred, recent) ?? (!preferred?.trim() && zones.length === 1 ? zones[0] : undefined);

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
  const max = Math.min(volume.max, volume.hard_limit_max ?? volume.max);
  const value = input.trim() === "" ? NaN : Number(input);
  if (!(value >= volume.min && value <= max)) throw new Error(`${name} takes a level from ${volume.min} to ${max}`);
  return value;
}

export function formatTime(seconds: number): string {
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.floor(seconds % 60)];
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

export function progressBar(position: number, length: number, width = 16): string {
  const played = Math.round(Math.min(position / length, 1) * (width - 1));
  return `${"━".repeat(played)}●${"─".repeat(width - 1 - played)}`;
}

// Titles are plain text, so characters with a meaning in Markdown are escaped.
export const escapeMarkdown = (text: string) => text.replace(/[\\`*_{}[\]()#+\-.!|<>~&$]/g, "\\$&");

export function volumeLabel({ volume }: Output): string {
  if (!volume) return "Fixed";
  if (volume.is_muted) return "Muted";
  if (volume.value === undefined) return "Up and down only";
  return volume.type === "db" ? `${volume.value} dB` : String(volume.value);
}
