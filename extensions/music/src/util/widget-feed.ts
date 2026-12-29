import { pipe } from "fp-ts/function";
import * as TE from "fp-ts/TaskEither";

import { hasAppleMusicSession } from "./apple-music-auth";
import { AppleMusicAuthorizationError, artworkUrl, getRecentlyPlayed, getRecommendations } from "./catalog-api";
import { CatalogPlaylist } from "./models";

export type Feed = "mixes" | "albums" | "songs";

export interface MusicItem {
  id: string;
  title: string;
  subtitle?: string;
  artwork: string | null;
  url: string | null;
  target: string;
}

function updatedLabel(playlist: CatalogPlaylist) {
  if (!playlist.lastModifiedDate) return;
  const modified = new Date(playlist.lastModifiedDate);
  if (Number.isNaN(modified.getTime())) return;
  const today = new Date();
  if (modified.toDateString() === today.toDateString()) return "Updated Today";
  today.setDate(today.getDate() - 1);
  if (modified.toDateString() === today.toDateString()) return "Updated Yesterday";
  return "Updated " + modified.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

// Apple's room titles are localized, and a mix may appear in several rooms.
const getMixes = (refresh: boolean) =>
  pipe(
    getRecommendations(refresh),
    TE.map((rooms) => rooms.flatMap((room) => room.playlists.filter((p) => p.playlistType === "personal-mix"))),
  );

// null means authorization is needed. An empty array is a valid signed-in feed.
export async function loadWidgetFeed(feed: Feed, refresh = false): Promise<MusicItem[] | null> {
  if (!(await hasAppleMusicSession())) return null;
  const response = feed === "mixes" ? await getMixes(refresh)() : await getRecentlyPlayed(feed, refresh)();
  if (response._tag === "Left") {
    if (response.left instanceof AppleMusicAuthorizationError) return null;
    throw response.left;
  }

  const items = new Map<string, MusicItem>();
  for (const entry of response.right) {
    const kind = "curator" in entry ? "playlist" : feed === "songs" ? "song" : "album";
    const id = `${kind}:${entry.id}`;
    if (!entry.id || !entry.title || items.has(id)) continue;
    const subtitle = "curator" in entry ? (feed === "mixes" ? updatedLabel(entry) : entry.curator) : entry.artist;
    const search = "artist" in entry && entry.artist ? `${entry.title} ${entry.artist}` : entry.title;
    const target =
      entry.url?.replace(/^https:/, "music:") ?? `music://music.apple.com/search?term=${encodeURIComponent(search)}`;
    items.set(id, { id, title: entry.title, subtitle, artwork: artworkUrl(entry.artwork, 80), url: entry.url, target });
    if (items.size === 12) break;
  }
  return [...items.values()];
}
