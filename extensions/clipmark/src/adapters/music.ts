import { getSelectedText } from "@raycast/api";
import { isAbsolute } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { linkingUrl } from "../deeplink";
import { Link, LinkingError } from "../link";
import { readWindow } from "./accessibility";
import { readApplication, runOSA } from "./automation";
import { lookupSong, SongMetadata } from "./music-catalog";
import { musicShareUrl } from "./music-share";
import { NetEaseLinkNeeded, netEaseShare, netEaseUrl } from "./netease";

const appleMusic = "com.apple.Music";
const neteaseMusic = "com.netease.163music";
export const musicApps = new Set([appleMusic, neteaseMusic]);

type Track = SongMetadata & {
  address: string;
  location: string;
  sourceId?: string;
  playing?: boolean;
  verifiedId?: string;
  playlistId?: string;
};
type AccessibleLink = { url: string; title: string };
type MusicWindow = { focused: AccessibleLink[]; selected: AccessibleLink[]; page: AccessibleLink[] };

// Read the focused item, selected rows, and document URL. Ordinary links elsewhere in the window
// can belong to recommendations and must not become the current song's link.
const windowScript = `
  function link(node) {
    return { url: text(node, "AXURL") || text(node, "AXDocument"), title: text(node, "AXTitle") || text(node, "AXDescription") };
  }
  function links(root, limit) {
    const queue = [root];
    const output = [];
    for (let count = 0; queue.length && count < limit; count++) {
      const node = queue.shift();
      if (!node) continue;
      const item = link(node);
      if (item.url) output.push(item);
      if (queue.length < limit) queue.push(...children(node).slice(0, limit - queue.length));
    }
    return output;
  }
  const focused = [];
  let node = attribute(app, "AXFocusedUIElement");
  for (let depth = 0; node && depth < 6; depth++) {
    const role = text(node, "AXRole");
    if (role === "AXWindow" || role === "AXApplication" || role === "AXWebArea") break;
    const item = link(node);
    if (item.url) focused.push(item);
    node = attribute(node, "AXParent");
  }
  const selected = [];
  const page = [link(window)];
  const queue = [window];
  for (let count = 0; queue.length && count < 500; count++) {
    const item = queue.shift();
    if (!item) continue;
    const role = text(item, "AXRole");
    if (role === "AXWebArea") page.push(link(item));
    if (role === "AXOutline" || role === "AXTable") {
      const rows = attribute(item, "AXSelectedRows");
      for (let i = 0; rows && i < rows.count; i++) selected.push(...links(rows.objectAtIndex(i), 60));
    }
    const isSelected = attribute(item, "AXSelected");
    if (isSelected && ObjC.unwrap(isSelected) === true) selected.push(...links(item, 60));
    if (queue.length < 500) queue.push(...children(item).slice(0, 500 - queue.length));
  }
  return { focused, selected, page };
`;

async function accessibleLinks(bundleId: string, app: string): Promise<Link[]> {
  const snapshot = await readWindow<MusicWindow>(bundleId, windowScript);
  if (!snapshot) return [];
  for (const scope of ["selected", "focused", "page"] as const) {
    const links = new Map<string, Link>();
    for (const item of snapshot[scope]) {
      const url = bundleId === appleMusic ? songUrl(item.url) : netEaseUrl(item.url);
      if (!url) continue;
      const title = item.title.trim() || app;
      links.set(url, bundleId === appleMusic ? catalogLink(title, url) : { kind: "item", app, title, url });
    }
    if (scope === "selected") {
      const songs = [...links.values()].filter((item) => {
        const url = new URL(item.url);
        return /\/song(?:\/|$)/.test(url.pathname) || (bundleId === appleMusic && url.searchParams.has("i"));
      });
      if (songs.length) return songs;
    }
    if (links.size === 1) return [...links.values()];
    if (links.size > 1) return [];
  }
  return [];
}

function titleOf(track: Track) {
  return [track.title.trim(), track.artist.trim()].filter(Boolean).join(" · ");
}

// A streaming track can have both a database ID and a persistent ID without being in the library.
// Verify the same lookup when copying and opening, including playlist-only tracks.
const musicLookup = String.raw`
  function findTrack(id, playlistId) {
    if (!/^[\da-f]{16}$/i.test(id)) return null;
    function inPlaylist(playlist) {
      try {
        const tracks = playlist.tracks.whose({ persistentID: id })();
        return tracks.find(track => track.persistentID() === id);
      } catch (error) {
        if (error.errorNumber === -1728 || error.number === -1728) return null;
        throw error;
      }
    }
    if (app.libraryPlaylists.length) {
      const track = inPlaylist(app.libraryPlaylists[0]);
      if (track) return { track };
    }
    if (/^[\da-f]{16}$/i.test(playlistId)) {
      const lists = app.playlists.whose({ persistentID: playlistId })();
      const list = lists.find(entry => entry.persistentID() === playlistId);
      const track = list && inPlaylist(list);
      if (track) return { track, playlistId };
    }
    return null;
  }`;

function songUrl(address: string) {
  address = address.replace(/^musics?:\/\//i, "https://");
  if (!URL.canParse(address)) return;
  const url = new URL(address);
  if (
    url.hostname !== "music.apple.com" ||
    url.username ||
    url.password ||
    url.port ||
    !["http:", "https:"].includes(url.protocol)
  )
    return;
  url.protocol = "https:";
  if (/\/song\/(?:[^/]+\/)?[1-9]\d*\/?$/.test(url.pathname)) return url.href;
  const ids = url.searchParams.getAll("i");
  if (/\/album\/(?:[^/]+\/)?[1-9]\d*\/?$/.test(url.pathname) && ids.length === 1 && /^[1-9]\d*$/.test(ids[0]))
    return url.href;
}

function libraryUrl({ verifiedId, playlistId }: Track) {
  if (verifiedId && /^[\da-f]{16}$/i.test(verifiedId)) return linkingUrl({ kind: "track", id: verifiedId, playlistId });
}

function catalogLink(title: string, webUrl: string, track?: Track): Link {
  const link: Link = { kind: "item", app: "Music", title, url: webUrl.replace(/^https:/, "music:"), webUrl };
  const local = track && libraryUrl(track);
  if (local) link.raycastUrl = local;
  return link;
}

function trackLink(track: Track): Link | undefined {
  const title = titleOf(track);
  if (!title) return;
  const direct = songUrl(track.address);
  if (direct) return catalogLink(title, direct, track);
  const location = track.location;
  if (isAbsolute(location)) return { kind: "item", app: "Music", title, url: pathToFileURL(location).href };
  if (URL.canParse(location)) {
    const url = new URL(location);
    if (url.protocol === "file:" && !url.hostname) {
      try {
        return { kind: "item", app: "Music", title, url: pathToFileURL(fileURLToPath(url)).href };
      } catch {
        // A malformed file path does not rule out a verified library reference.
      }
    }
  }
  const url = libraryUrl(track);
  if (url) return { kind: "item", app: "Music", title, url };
}

export async function musicLinks(bundleId: string, allowCatalog = false): Promise<Link[]> {
  if (bundleId === appleMusic) {
    const tracks = await readApplication<Track[]>(
      bundleId,
      `${musicLookup}
       function read(item, name) {
         try { const value = item[name](); return value ? String(value) : ""; } catch (_) { return ""; }
       }
       // An unreadable selection is not evidence that the user wants the playing track.
       const selection = app.selection();
       let tracks = selection == null ? [] : Array.isArray(selection) ? selection : [selection];
       const playing = !tracks.length;
       if (playing) {
         try { const current = app.currentTrack(); if (current.exists()) tracks = [current]; } catch (_) {}
       }
       return tracks.map(track => {
         const title = read(track, "name");
         const artist = read(track, "artist");
         const location = read(track, "location");
         const address = read(track, "address") || (playing ? read(app, "currentStreamURL") : "");
         const id = read(track, "persistentID");
         const item = { title, artist, address, location, sourceId: id, playing };
         if (!location && id) {
           let source;
           try { source = playing ? app.currentPlaylist() : track.container(); } catch (_) {}
           let match;
           try { match = findTrack(id, read(source, "persistentID")); } catch (_) {}
           if (match) {
             item.verifiedId = id;
             item.playlistId = match.playlistId;
           }
         }
         if (${allowCatalog === true} && !item.verifiedId && !location) {
           item.album = read(track, "album");
           item.duration = Number(read(track, "duration"));
           item.trackNumber = Number(read(track, "trackNumber"));
           item.discNumber = Number(read(track, "discNumber"));
         }
         return item;
       });`,
    );
    if (tracks.length === 1) {
      const track = tracks[0];
      if (track.sourceId && !songUrl(track.address)) {
        const shared = await musicShareUrl(track.sourceId, !!track.playing, !!trackLink(track) || allowCatalog);
        const url = shared && songUrl(shared);
        if (url) return [catalogLink(titleOf(track) || "Music", url, track)];
      }
    }
    if (tracks.length) {
      const links: Link[] = [];
      for (const track of tracks) {
        const direct = trackLink(track);
        if (direct) {
          links.push(direct);
          continue;
        }
        const url = allowCatalog ? await lookupSong(track) : undefined;
        if (!url) {
          if (tracks.length > 1)
            throw new LinkingError("Music could not identify all selected tracks. Nothing was copied.");
          throw new LinkingError(
            allowCatalog
              ? "No unique song match. Use Share > Copy Link in Music."
              : "No exact link. Use Share > Copy Link in Music.",
          );
        }
        links.push(catalogLink(titleOf(track), url));
      }
      return links;
    }
    const accessible = await accessibleLinks(bundleId, "Music");
    if (accessible.length) return accessible;
    throw new LinkingError(
      "Select a song in Music or start playback first. Some streaming tracks need Share > Copy Link.",
    );
  }
  if (bundleId !== neteaseMusic) throw new LinkingError("This music app is not supported.");
  const accessible = await accessibleLinks(bundleId, "NetEase Music");
  if (accessible.length) return accessible;
  const shared = netEaseShare(await getSelectedText().catch(() => ""));
  if (shared) return [shared];
  throw new NetEaseLinkNeeded();
}

export async function openTrack(id: unknown, playlistId?: unknown): Promise<void> {
  if (
    typeof id !== "string" ||
    !/^[\da-f]{16}$/i.test(id) ||
    (playlistId !== undefined && (typeof playlistId !== "string" || !/^[\da-f]{16}$/i.test(playlistId)))
  ) {
    throw new LinkingError("This Music track link is invalid.");
  }
  const result = await runOSA(
    "JavaScript",
    `function run(argv) {
      const app = Application(argv[0]);
      ${musicLookup}
      app.activate();
      const match = findTrack(argv[1], argv[2]);
      if (!match) return "missing";
      app.reveal(match.track);
      return "opened";
    }`,
    appleMusic,
    id,
    playlistId ?? "",
  );
  if (result !== "opened") throw new LinkingError("Track not found in this Mac’s Music library or playlist.");
}
