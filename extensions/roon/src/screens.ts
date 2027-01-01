import { isText, isTextOrNone, type Kind, type Music } from "./music.ts";
import type { SavedZone } from "./view";

/** What Now Playing shows until it is connected, when a tool or another screen has just started music. */
export type Started = { title: string; about?: string; image?: string; zone: SavedZone };
/** What Search Roon shows in place of a search, when a tool offers a choice. */
export type Offer = { zone: SavedZone; isMuted?: boolean; items: (Music & { about?: string })[] };

// Any link can open these screens with a context of its own. One that no tool of this extension makes is left out, and the
// screen opens as usual. Covers come as Roon's keys and not as addresses, so nothing is loaded from anywhere else.
const KINDS: Kind[] = ["album", "artist", "track", "playlist", "station"];
export const readZone = (zone?: SavedZone) => (isText(zone?.name) && isTextOrNone(zone?.output) ? zone : undefined);
export const readStarted = (started?: Started) =>
  isText(started?.title) && [started?.about, started?.image].every(isTextOrNone) && readZone(started?.zone)
    ? started
    : undefined;
export const readOffer = (offer?: Offer) =>
  readZone(offer?.zone) && Array.isArray(offer?.items) && offer.items.length && offer.items.every(isOffered)
    ? offer
    : undefined;
const isOffered = (item?: Offer["items"][number]) =>
  KINDS.includes(item?.kind as Kind) &&
  isText(item?.title) &&
  [item?.subtitle, item?.image, item?.search, item?.about].every(isTextOrNone);
