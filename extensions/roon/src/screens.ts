import type { Music } from "./music";
import type { SavedZone } from "./view";

/** What Now Playing shows until it is connected, when a tool or another screen has just started music. */
export type Started = { title: string; about?: string; cover?: string; zone: SavedZone };
/** What Search Roon shows in place of a search, when a tool offers a choice. */
export type Offer = { zone: SavedZone; isMuted?: boolean; items: (Music & { about?: string; cover?: string })[] };

// The largest cover is 212 points wide, and a sharp screen has two pixels for each. One size for both screens, so that a
// cover stays when the next one opens. Now Playing hands it to Raycast every second, so it is no larger.
export const COVER_SIZE = 440;
