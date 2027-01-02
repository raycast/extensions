import type { Tool } from "@raycast/api";
import { about, advised, checkZone, inRoom, isShuffled, knownZone, loadShown } from "../ai";
import { type Kind, play } from "../music";
import { showScreen } from "../run";
import type { Started } from "../screens";
import { savedZone } from "../view";
import { isSilent } from "../volume";

type Input = {
  /** The kind that find-music was asked for. */
  kind: Kind;
  /** The id exactly as find-music returned it. Only this tells recordings with the same title and artists apart. */
  id: string;
  /** The title exactly as find-music returned it. */
  title: string;
  /** The subtitle exactly as find-music returned it. */
  subtitle?: string;
  /** The exact name of a zone from find-music. The room that the user named can also be one of the outputs of a zone. If it is neither, ask instead of playing. If the user named no room, take the zone with isCurrent, unless a note says to ask. */
  zone: string;
  /** The id of that zone exactly as find-music returned it. */
  zoneId: string;
};

/** Plays a result of find-music now, in place of what plays in that zone. */
export default async function playMusic({ zone, zoneId, ...wanted }: Input) {
  return advised(async () => {
    const music = await loadShown(wanted);
    let started: Started | undefined;
    let isMuted = false;
    const message = await inRoom(async (roon, target) => {
      checkZone(target, zoneId);
      const played = await play(roon, target, music);
      started = { title: music.title, about: about(music), image: music.image, zone: savedZone(target) };
      isMuted = isSilent(target);
      return played;
    }, zone);
    // Raycast can approve this tool without asking, and then the user has seen nothing of what plays.
    const isShown = await showScreen("now-playing", { started });
    const seen = isShown ? "The user sees what plays on a screen that has just opened. " : "";
    const notes = [`${seen}Answer with one short sentence that names the zone.`];
    if (isMuted) notes.push("This zone is muted, so tell the user that nothing is heard until it is unmuted.");
    return { message, notes };
  });
}

const QUESTIONS: Record<Kind, string> = {
  album: "Play this album",
  artist: "Play this artist",
  track: "Play this track",
  playlist: "Play this playlist",
  station: "Start this radio station",
};

export const confirmation: Tool.Confirmation<Input> = async ({ zone: name, zoneId, ...wanted }) =>
  advised(async () => {
    const music = await loadShown(wanted);
    const { kind, title, subtitle, cover, copy, alike, entries } = music;
    const { zone: room, isRecent } = await knownZone(name);
    checkZone(room, zoneId);
    const zone = room.display_name;
    const matches = copy
      ? `${copy} of ${alike} with this title and artist`
      : entries
        ? `First of ${entries} that look the same`
        : undefined;
    return {
      message: `${isShuffled(music) ? "Shuffle this artist" : QUESTIONS[kind]} in **${zone}**?`,
      image: cover,
      info: [
        { name: kind === "artist" ? "Artist" : "Title", value: title },
        { name: "Artist", value: kind === "album" || kind === "track" ? subtitle : undefined },
        { name: "Zone", value: isRecent && isSilent(room) ? `${zone} (muted)` : zone },
        { name: "Matches", value: matches },
      ],
    };
  });
