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
