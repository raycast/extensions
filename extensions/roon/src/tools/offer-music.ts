import { about, advised, checkZone, knownZone, loadFound } from "../ai";
import type { Kind } from "../music";
import { showScreen } from "../run";
import type { Offer } from "../screens";
import { savedZone } from "../view";
import { isSilent } from "../volume";

type Input = {
  /** The kind that find-music was asked for. */
  kind: Kind;
  /** The ids of all results that are what the user asked for, best first, exactly as find-music returned them. */
  ids: string[];
  /** The exact name of the zone from find-music in which the choice will play, as for play-music. If it is not clear which one, ask for the room first. */
  zone: string;
  /** The id of that zone exactly as find-music returned it. */
  zoneId: string;
};

/** Opens a screen that shows results of find-music with their covers, so that the user can choose one. Plays nothing. */
export default async function offerMusic({ kind, ids, zone: name, zoneId }: Input) {
  return advised(async () => {
    const { zone, isRecent } = await knownZone(name);
    checkZone(zone, zoneId);
    const found = await loadFound(kind);
    const wanted = [...new Set(ids)].map((id) => {
      const item = found.find((other) => other.id === id);
      if (!item) throw new Error(`Nothing was shown. The id "${id}" is not what find-music has returned last.`);
      return item;
    });
    const repeated = wanted.find(({ entries }) => entries);
    if (repeated) throw new Error(`Nothing was shown, because several tracks look like "${repeated.title}".`);
    if (wanted.length < 2) throw new Error("Nothing was shown, because one result is no choice.");

    const items = wanted.map((item) => {
      const { title, subtitle, image, search } = item;
      return { kind, title, subtitle, image, search, about: about(item) };
    });
    const isMuted = isRecent && isSilent(zone);
    const offer: Offer = { zone: savedZone(zone), isMuted, items };
    const isOpen = await showScreen("search", { offer });
    const room = `${zone.display_name}${isMuted ? ", which is muted" : ""}`;
    const notes = [
      isOpen
        ? `Nothing plays yet. The user chooses on a screen that has just opened, and it plays in ${room}. Answer with one short sentence that says so, and do not repeat the titles.`
        : `Nothing plays yet, and Raycast could not open the screen with the covers. List choices with their numbers, titles and subtitles, and ask which one to play in ${room}.`,
      "If the user names one of choices in the chat instead, play that one with play-music.",
    ];
    const choices = wanted.map(({ id, title, subtitle }, index) => ({ number: index + 1, id, title, subtitle }));
    return { choices, notes };
  });
}
