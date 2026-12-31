import { createHash } from "node:crypto";
import { LocalStorage } from "@raycast/api";
import { itemId, plain } from "./browse";
import type { Choice, Kind, Music } from "./music";
import type { Roon } from "./roon";
import { explain, runForAI, zonesForAI } from "./run";
import { loadLast, loadRecent, loadZone } from "./store";
import { findZone, isPlaying, pickZone, type Zone, zoneIdOf } from "./view";

export const inList = (names: string[]) => new Intl.ListFormat("en").format(names);

// The AI reads an error instead of the user, so it also has to say what to do next.
const NEXT: [RegExp, string][] = [
  [/^Not connected/, "Ask the user to check that the Roon Server is on, and to run Connect to Roon in Raycast."],
  [/ (playlist|station)s match/, "Only their names could tell them apart, so the user has to change one in Roon."],
  [/no choice/, "Play it with play-music, unless the user only wants to see it."],
  [/tracks look like/, "Find the album that the user means, and offer or play that instead."],
  [/^Nothing was (played|shown)|out of date/, "Call find-music again, and pass on exactly what it returns."],
  [
    /when Roon was last asked|^No zone was named/,
    "Nothing was done. Call get-zones, then try again with a name from it. If the room is still missing, ask.",
  ],
  [/Roon has no zones/, "Nothing was done. The user has to turn on an audio device first."],
  [
    /Zones: /,
    "Nothing was done. Use one of these names only if it is surely the room that is meant, otherwise ask. The outputs in get-zones show which rooms play together.",
  ],
  [/^(Choose a zone|Zone ".*" not found)/, "Nothing was done. Get the zones with get-zones and ask which one to use."],
  [/interrupted|did not answer/, "It may have worked all the same, so look with get-zones before you repeat a change."],
  [/choose what to play/, "Roon does not play this directly. Take another result, or ask."],
  [/^Nothing to play/, "Find something with find-music, then start it with play-music."],
  [/different volume scales/, 'Nothing was done. Set one output at a time, or offer "up" or "down" instead.'],
  [/has no output/, "Nothing was done. Use one of these names, or ask which room is meant."],
  [/takes a level/, "Nothing was done. Tell the user this range, and do not pick another level yourself."],
  [
    /since get-zones returned it/,
    "Nothing was done. Call get-zones, then try again with the name and the id it returns now. A level has to be right on the scale it shows.",
  ],
  [/only supports volume up and down/, 'Nothing was done. Offer "up" or "down" instead.'],
];

export const advised = <T>(task: () => Promise<T>): Promise<T> =>
  task().catch((error) => {
    const message = explain(error);
    const next = NEXT.find(([pattern]) => pattern.test(message))?.[1];
    throw new Error(next ? `${message.replace(/\.$/, "")}. ${next}` : message, { cause: error });
  });

// Where music plays, if the current zone is only a guess at the room that is meant. The user hears another one.
function doubt(zones: Zone[], current?: Zone) {
  const playing = zones.filter(isPlaying);
  const names = inList(playing.map(({ display_name }) => display_name));
  if (playing.length > 1) return names;
  return current && playing.length && playing[0] !== current
    ? `${names}, and the current zone is ${current.display_name}`
    : undefined;
}

// Runs a task in the zone with this name or in the current one, unless that is in doubt. What is paused there can be
// resumed while music plays in one other room.
export const inRoom = (task: Parameters<typeof runForAI>[0], name?: string, isResume = false) =>
  runForAI(async (roon, zone) => {
    const where = name ? undefined : doubt(roon.zones, isResume ? undefined : zone);
    if (!where) return task(roon, zone);
    throw new Error(`Nothing was done, because music plays in ${where}. Ask which one is meant, then name it.`);
  }, name);

const RECENT_MS = 60_000;

// For a card, which is there before anything connects. The last connection has saved the zones, and since then a room
// may have been turned on or its volume changed.
export async function knownZone(name = ""): Promise<{ zone: Zone; isCurrent: boolean; isRecent: boolean }> {
  const { zones = [], at = 0 } = (await loadLast()) ?? {};
  const zone = findZone(zones, { name });
  if (zone) {
    const current = pickZone(zones, ...(await Promise.all([loadZone(), loadRecent()])));
    return { zone, isCurrent: zone === current, isRecent: Date.now() - at < RECENT_MS };
  }
  throw new Error(name ? `${name} was not there when Roon was last asked` : "No zone was named");
}

// By now another device can have the name that the AI has seen, also between a card and the tool that follows it. These two
// share only what the AI passes on, so the id in there tells both whether it still is the same zone.
export function checkZone(zone: Zone, id: string | undefined) {
  if (zoneIdOf(zone) !== id) throw new Error(`${zone.display_name} may have changed since get-zones returned it`);
}

// The notes say when to ask, because the AI may have a result without the instructions at hand.
export async function describeZones({ zones }: Roon) {
  const described = await zonesForAI(zones);
  const current = zones[described.findIndex(({ isCurrent }) => isCurrent)];
  const where = doubt(zones, current);
  const notes: string[] = [];
  if (!zones.length) {
    notes.push("Roon has no zones right now, so nothing can play. The user has to turn on an audio device first.");
  } else if (where) {
    notes.push(`Music plays in ${where}. If the user named no room, ask which one before you change anything.`);
  } else if (!current) {
    notes.push("No zone is current. If the user named no room, ask which one before you change anything.");
  } else {
    // Models ask for the room even when only one is meant.
    notes.push(
      `If the user named no room, use ${current.display_name} and do not ask which one. If they named one that is not in this list, use none, but name these and ask.`,
    );
  }
  return { zones: described, notes };
}

// A result of find-music with what the AI does not get from it: the address of its cover, and how many read the same.
export type Shown = Choice & { id: string; cover?: string; alike: number };

// Made from all that is known of a recording, so that it means the same one whatever is searched for in between.
export const idOf = (item: Choice) =>
  createHash("sha256")
    .update(`${itemId(item)}\n${item.image ?? ""}`)
    .digest("hex")
    .slice(0, 6);

// Roon offers no plain play for artists. Only when there is a single album is that one played from its beginning.
export const isShuffled = ({ kind, subtitle }: Music) => kind === "artist" && subtitle !== "1 Album";
// On a screen, where the line below a title can say nothing about what plays.
export const about = (music: Music) =>
  isShuffled(music) ? "Shuffled" : music.kind === "station" ? "Live Radio" : music.subtitle;

const key = (kind: Kind) => `found-${kind}`;
export const saveShown = (kind: Kind, shown: Shown[]) => LocalStorage.setItem(key(kind), JSON.stringify(shown));
// What find-music has returned last.
export const loadFound = async (kind: Kind): Promise<Shown[]> =>
  JSON.parse((await LocalStorage.getItem<string>(key(kind))) ?? "[]");

export type Wanted = { kind: Kind; id: string; title: string; subtitle?: string };
// Only what find-music has returned last, because a title that the AI has from elsewhere could be another recording. The
// title and the artists have to fit the id, in case the AI has mixed up two results.
export async function loadShown({ kind, id, title, subtitle }: Wanted): Promise<Shown> {
  const found = (await loadFound(kind)).find(
    (item) =>
      item.id === id &&
      plain(item.title) === plain(title) &&
      (!subtitle || plain(item.subtitle ?? "") === plain(subtitle)),
  );
  if (!found) throw new Error(`Nothing was played. "${title}" with this id is not what find-music has returned last.`);
  return found;
}
