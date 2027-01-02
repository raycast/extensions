import type { Music } from "./music.ts";
import { shorten } from "./view.ts";

const MAX = 64;

// As many whole names as there is room for, and at least the first.
function names(line: string, room: number) {
  const all = line.split(", ");
  while (all.length > 1 && all.join(", ").length > room) all.pop();
  return shorten(all.join(", "), Math.max(room, 24));
}

// The name that is filled in for a Quicklink. Recordings of a work share its title, so the title gives way to the artist
// and the zone, which tell them apart.
export function quicklinkName({ kind, title, subtitle }: Music, zone?: string): string {
  const room = zone ? ` (${shorten(zone, 20)})` : "";
  const left = MAX - `Play ${title} — ${room}`.length;
  const by = kind === "album" && subtitle ? ` — ${names(subtitle, left)}` : "";
  return `Play ${shorten(title, MAX - `Play ${by}${room}`.length)}${by}${room}`;
}
