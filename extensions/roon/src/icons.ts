import { Icon, Image } from "@raycast/api";
import type { BrowseItem, BrowseList } from "./browse";
import { isComposer, listsWorks } from "./covers";

export const ACTION_ICONS: Record<string, Icon> = {
  "Add Next": Icon.ArrowRightCircle,
  Queue: Icon.PlusCircle,
  Shuffle: Icon.Shuffle,
  "Start Radio": Icon.Livestream,
};

const SERVICES = ["qobuz", "tidal", "kkbox"];
// Roon's names for its categories. Each icon stands for the category and for entries in it without a picture.
const CATEGORY_ICONS = new Map<string, Icon>([
  ["library", Icon.Headphones],
  ["artists", Icon.Microphone],
  ["albums", Icon.Cd],
  ["tracks", Icon.Music],
  ["composers", Icon.Person],
  ["compositions", Icon.Book],
  ["works", Icon.Book],
  ["genres", Icon.Hashtag],
  ["tags", Icon.Tag],
  ["playlists", Icon.BulletPoints],
  ["my live radio", Icon.Livestream],
  ...SERVICES.map((name): [string, Icon] => [name, Icon.Cloud]),
]);
const PEOPLE = ["artists", "composers"];

// A streaming service in the library menu. An album or artist with such a name has a picture.
export const isService = (item: BrowseItem) =>
  item.hint === "list" && !item.image_key && SERVICES.includes(item.title.toLowerCase());

export const cover = (
  source: string,
  fallback: Image.Fallback = Icon.Music,
  mask = Image.Mask.RoundedRectangle,
): Image => ({
  source,
  fallback,
  mask,
});

// An icon of Raycast would fill a tile of a grid up to its edges.
const tile = (shape: string) => {
  const draw = (color: string) =>
    `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-40 -40 104 104" fill="none" stroke="${color}" stroke-width="1.6" stroke-linejoin="round">${shape}</svg>`).toString("base64")}`;
  return { light: draw("#6e6e73"), dark: draw("#98989d") };
};
const PLAY_TILE = tile('<path d="M6 3.5v17L20 12Z"/>');
const ALBUM_TILE = tile('<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/>');

// Sharp in a window with five covers side by side.
const TILE_SIZE = 300;

/** What a list of albums shows as large covers. */
export const tileFor = (item: BrowseItem, imageUrl: (key: string, size: number) => string): Image.ImageLike =>
  item.image_key
    ? { source: imageUrl(item.image_key, TILE_SIZE), fallback: ALBUM_TILE }
    : { source: item.hint === "list" ? ALBUM_TILE : PLAY_TILE };

export function iconFor(
  item: BrowseItem,
  list: BrowseList | undefined,
  imageUrl: (key: string) => string,
  inService = false,
): Image.ImageLike {
  const parent = list?.title.toLowerCase() ?? "";
  const category = isComposer(item)
    ? Icon.Person
    : (CATEGORY_ICONS.get(parent) ?? (list && listsWorks(list) ? Icon.Book : undefined));
  if (item.image_key) {
    const isPerson = PEOPLE.includes(parent) || isComposer(item);
    return cover(imageUrl(item.image_key), category, isPerson ? Image.Mask.Circle : undefined);
  }
  if (/^Play (Album|Artist|Composer|Playlist|Genre|Work)$/.test(item.title)) return Icon.Play;
  if (item.hint === "action") return ACTION_ICONS[item.title] ?? category ?? Icon.Play;
  if (item.hint === "list") {
    // "Library" lists categories, so there the entry's own name says more.
    const inherited = parent === "library" ? undefined : category;
    return CATEGORY_ICONS.get(item.title.toLowerCase()) ?? inherited ?? (inService ? Icon.Cloud : Icon.Folder);
  }
  // Roon sends no picture for the tracks of an album, only for the album itself.
  return list?.image_key ? cover(imageUrl(list.image_key)) : Icon.Music;
}
