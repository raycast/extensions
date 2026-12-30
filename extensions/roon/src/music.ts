import {
  type BrowseApi,
  type BrowseItem,
  type BrowseList,
  BrowseSession,
  filterItems,
  type Hierarchy,
  itemId,
  plain,
} from "./browse.ts";
import { Refusal, type SavedZone, shorten, type Zone } from "./view.ts";

export type Kind = "album" | "artist" | "track" | "playlist" | "station";
// Roon's item keys only work while a list is open, so music is found again by what the list has shown.
export type Music = {
  kind: Kind;
  title: string;
  // The line below the title, which names the artists of an album or track.
  subtitle?: string;
  // Roon's key for the cover. It tells recordings with the same title and artists apart.
  image?: string;
  // The text of the search that has shown it, because Roon does not find every album by its own title.
  search?: string;
};
// What a Quicklink holds. People keep them for years, so fields can be added, but never renamed or given another
// meaning. Older versions ignore a field they do not know, so what they must not play needs a new kind.
export type Link = Music & { zone?: SavedZone };
// What the AI can choose from. Results that read the same are numbered, because only their covers differ. Tracks that
// also share the cover are one choice with their number, because in a box they can belong to different works.
export type Choice = Music & { copy?: number; entries?: number };

type Found = { session: BrowseSession; level: number; items: BrowseItem[] };

// The user's own. Roon answers these within milliseconds, while a search takes seconds.
const LISTS: Partial<Record<Kind, Hierarchy>> = { album: "albums", playlist: "playlists", station: "internet_radio" };
// Roon's names for the groups in a search.
const GROUPS: Partial<Record<Kind, string>> = { album: "Albums", artist: "Artists", track: "Tracks" };

async function whole(session: BrowseSession, { list, items }: { list?: BrowseList; items: BrowseItem[] }) {
  const rest = list ? await session.rest(list, items.length) : [];
  return { session, level: list?.level ?? 0, items: [...items, ...rest] };
}

async function own(api: BrowseApi, kind: Kind, zoneId?: string): Promise<Found> {
  const session = new BrowseSession(api, LISTS[kind]!, () => zoneId);
  return whole(session, await session.root());
}

async function search(api: BrowseApi, kind: Kind, text: string, zoneId?: string): Promise<Found> {
  const session = new BrowseSession(api, "search", () => zoneId);
  const { list, items } = await session.root(text);
  // Not the best match above the groups, because Roon does not tell what that is. It can be an interview.
  const group = items.find((item) => item.title === GROUPS[kind] && / Results?$/.test(item.subtitle ?? ""));
  return whole(session, group ? await session.open(group, list!.level) : { items: [] });
}

// Everything that a list shows of an item.
const look = (item: BrowseItem) => `${itemId(item)}\n${item.image_key ?? ""}`;

export async function listMusic(api: BrowseApi, kind: Kind, text: string): Promise<Choice[]> {
  const isSearch = !!GROUPS[kind];
  const items = isSearch ? (await search(api, kind, text)).items : filterItems((await own(api, kind)).items, text);
  // Two that look the same in every way are no choice.
  const entries = new Map<string, number>();
  for (const item of items) entries.set(look(item), (entries.get(look(item)) ?? 0) + 1);
  const shown = [...new Map(items.map((item) => [look(item), item])).values()];
  return shown.map((item) => {
    const alike = shown.filter((other) => itemId(other) === itemId(item));
    const count = entries.get(look(item))!;
    return {
      kind,
      title: item.title,
      ...(item.subtitle && { subtitle: item.subtitle }),
      ...(item.image_key && { image: item.image_key }),
      ...(isSearch && { search: text }),
      ...(alike.length > 1 && { copy: alike.indexOf(item) + 1 }),
      ...(kind === "track" && count > 1 && { entries: count }),
    };
  });
}

// Finds exactly this music, or throws. More than one item is only returned when they look the same in every way.
async function find(api: BrowseApi, { kind, title, subtitle, image, search: text }: Music, zoneId: string) {
  // Only here the line below the title belongs to the name. A playlist has its number of tracks there, which changes.
  const by = kind === "album" || kind === "track" ? (subtitle ?? "") : undefined;
  // "Rosé" and "Rose" can be two playlists. Only with the same cover may the spelling differ.
  const spelled = image ? plain : (text: string) => text.normalize("NFC");
  const isSame = (item: BrowseItem) =>
    spelled(item.title) === spelled(title) && (by === undefined || spelled(item.subtitle ?? "") === spelled(by));
  // One name narrows the search down. With a whole cast Roon may find nothing.
  const name = by?.split(/[,/;&]| feat/)[0] ?? "";
  // Roon lists "Goldberg Variations (Album of 1956)" only for a text without the part in brackets.
  const bare = title.replace(/\s*[([][^()[\]]*[)\]]/g, "");
  const texts = new Set([text ?? "", `${title} ${name}`.trim(), `${bare} ${name}`.trim(), title].filter(Boolean));
  const places = [
    ...(LISTS[kind] ? [() => own(api, kind, zoneId)] : []),
    ...(GROUPS[kind] ? [...texts].map((entry) => () => search(api, kind, entry, zoneId)) : []),
  ];
  const short = shorten(title);
  let hasOther = false;
  for (const open of places) {
    const place = await open();
    const same = place.items.filter(isSame);
    // One without a cover is not the one with a cover either. Only playlists and stations are listed without one.
    const items = image || GROUPS[kind] ? same.filter((item) => (item.image_key || undefined) === image) : same;
    if (items.length) {
      // Without a cover, as playlists and stations are listed, two can hold different music and still look the same.
      const count = items[0].image_key ? new Set(items.map(look)).size : items.length;
      if (count > 1) throw new Refusal("several", `Nothing was played. ${count} ${kind}s match "${short}".`);
      return { ...place, items };
    }
    hasOther ||= same.length > 0;
  }
  if (!hasOther) throw new Refusal("missing", `Nothing was played. "${short}" was not found.`);
  // Nothing in Roon tells an album with a new cover from another recording.
  throw new Refusal("cover", `Nothing was played. "${short}" has another cover now, so it may be another recording.`);
}

// Returns what plays, with what the user could not know otherwise. Something else than playing it can be asked for.
export async function play(api: BrowseApi, zone: Zone, music: Music, wanted?: string): Promise<string> {
  const { session, level, items } = await find(api, music, zone.zone_id);
  const action = await session.play(items[0], level, zone.zone_id, wanted);
  return `${action === "Shuffle" ? "Shuffling" : "Playing"} ${shorten(music.title)}${items.length > 1 ? ` (first of ${items.length} alike)` : ""}`;
}

export const isText = (value: unknown) => typeof value === "string" && value !== "";
export const isTextOrNone = (value: unknown) => value === undefined || isText(value);

// Raycast hands over whatever the link says. If a part cannot be read, the whole link is refused, because without its
// zone the music would play in another room, and without its cover it could be another recording.
export function readLink(context?: Partial<Link>): Link | undefined {
  const { kind, title, subtitle, image, search: text, zone } = context ?? {};
  if (kind !== "album" && kind !== "playlist" && kind !== "station") return undefined;
  if (!isText(title) || (kind === "album" && !isText(subtitle))) return undefined;
  // The name alone could be that of another room by now.
  if (zone !== undefined && !(isText(zone?.name) && isText(zone?.output))) return undefined;
  if (![subtitle, image, text].every(isTextOrNone)) return undefined;
  return { kind, title: title!, subtitle, image, search: text, zone };
}

const COUNT = /^[\d,.]+ (Album|Artist|Composition|Result|Track)s?\b/;

// Whether a list shows albums, with nothing else than an entry above them that plays all. Roon names some of these lists
// after an artist or, on a streaming service, after their editors.
export function isAlbumList(items: BrowseItem[]): boolean {
  const lists = items.filter((item) => item.hint === "list");
  return (
    lists.some((item) => item.image_key && item.subtitle) &&
    lists.every(({ subtitle, image_key: image }) => (subtitle ? !COUNT.test(subtitle) : !!image))
  );
}

// What a Quicklink can be made for. The text is that of the search which shows the item.
export function linkable(
  { title, subtitle, image_key: image, hint }: BrowseItem,
  list: BrowseList,
  { hierarchy, inService, search: text }: { hierarchy: Hierarchy; inService?: boolean; search?: string },
): Music | undefined {
  const parent = list.title.toLowerCase();
  if (hint === "action") return parent === "my live radio" ? { kind: "station", title } : undefined;
  // Playlists of a search or a streaming service may not be among the user's own.
  const isOwn = hierarchy !== "search" && !inService;
  // The first row inside a playlist.
  if (title === "Play Playlist" && !subtitle) return isOwn ? { kind: "playlist", title: list.title } : undefined;
  if (hint !== "list") return undefined;
  if (parent === "playlists") return isOwn ? { kind: "playlist", title } : undefined;
  if (!image || !subtitle || COUNT.test(subtitle)) return undefined;
  return { kind: "album", title, subtitle, image, ...(text && { search: text }) };
}
