import { Clipboard, LocalStorage } from "@raycast/api";
import { Current, currentSong, perform, search, songName } from "./sonora";

/** The addresses each service gives its songs. The rest have none that work for other people. */
const LINKS: Record<string, (id: string) => string | Promise<string>> = {
  apple: async (id) => `https://music.apple.com/${await appleStore()}song/${id}`,
  deezer: (id) => `https://www.deezer.com/track/${id}`,
  spotify: (id) => `https://open.spotify.com/track/${id}`,
  tidal: (id) => `https://tidal.com/browse/track/${id}`,
  youtube: (id) => `https://music.youtube.com/watch?v=${id}`,
};

/**
 * The country part of Apple Music links, such as "in/". Without it a link opens in the US store, which may not have
 * the song. Sonora only shows it in search results, so it's looked up once and kept.
 */
async function appleStore() {
  const kept = await LocalStorage.getItem<string>("apple-store");
  if (kept) return kept;
  const hits = await search("a", AbortSignal.timeout(5_000)).catch(() => []);
  const store = /^https:\/\/music\.apple\.com\/([a-z]{2}\/)/.exec(hits[0]?.link ?? "")?.[1];
  if (store) await LocalStorage.setItem("apple-store", store);
  return store ?? "";
}

async function linkTo({ track: { id }, provider }: Current) {
  const link = LINKS[provider ?? ""];
  // Uploads have ids of their own: "i.…" on Apple Music and "-…" on Deezer.
  const isUpload = (provider === "apple" && id?.startsWith("i.")) || (provider === "deezer" && id?.startsWith("-"));
  if (!link || !id || isUpload) throw new Error("This song has no link to share");
  return link(encodeURIComponent(id));
}

export default () =>
  perform(async () => {
    const song = await currentSong();
    await Clipboard.copy(await linkTo(song));
    return `Copied link to ${songName(song)}`;
  });
