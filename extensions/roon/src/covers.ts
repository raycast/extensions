import { type BrowseApi, type BrowseItem, type BrowseList, BrowseSession, itemId } from "./browse.ts";

// Roon sends no picture for composers, works and the recordings of a work. It does send them for artists and
// albums, so those are matched by name.
export type LibraryPictures = { artists: Map<string, string>; recordings: Map<string, string> };

const COMPOSER = /^[\d,.]+ Compositions?$/;
export const isComposer = ({ subtitle }: { subtitle?: string | null }) => COMPOSER.test(subtitle ?? "");
export const listsWorks = (list: BrowseList) =>
  isComposer(list) || ["works", "compositions"].includes(list.title.toLowerCase());

export async function libraryPictures(api: BrowseApi): Promise<LibraryPictures> {
  const session = new BrowseSession(api, "browse");
  const root = await session.root();
  const library = root.items.find(({ title }) => title === "Library");
  const categories = library && (await session.open(library, root.list!.level));
  const all = async (name: string) => {
    const category = categories?.items.find(({ title }) => title === name);
    if (!category) return [];
    const { list, items } = await session.open(category, categories!.list!.level);
    return (list ? [...items, ...(await session.rest(list, items.length))] : []).filter((item) => item.image_key);
  };
  return {
    artists: new Map((await all("Artists")).map((item) => [item.title, item.image_key!])),
    // Roon's title for a recording in the list of a work.
    recordings: new Map((await all("Albums")).map((item) => [`On ${item.title} by ${item.subtitle}`, item.image_key!])),
  };
}

async function artistPicture(api: BrowseApi, name: string) {
  const session = new BrowseSession(api, "search");
  const { list, items } = await session.root(name);
  const artists = items.find(({ title }) => title === "Artists");
  if (!list || !artists) return undefined;
  return (await session.open(artists, list.level)).items.find(({ title }) => title === name)?.image_key ?? undefined;
}

export async function findCovers(
  api: BrowseApi,
  session: BrowseSession,
  { list, items }: { list: BrowseList; items: BrowseItem[] },
  library: () => Promise<LibraryPictures>,
  onCovers: (covers: Map<string, string>) => void,
  isStale: () => boolean,
) {
  const bare = items.filter((item) => !item.image_key && item.item_key);
  const composers = bare.filter((item) => item.hint === "list" && isComposer(item));
  const recordings = bare.filter((item) => item.hint === "action_list" && item.title.startsWith("On "));
  const works = listsWorks(list) ? bare.filter((item) => item.hint === "list" && !isComposer(item)) : [];
  if (!composers.length && !recordings.length && !works.length) return;

  // Looking into a work moves the position, which must not happen once the user has opened something.
  const { opens } = session;
  const hasMoved = () => isStale() || session.opens !== opens;
  const pictures = await library();
  const covers = new Map<string, string>();
  const add = (item: BrowseItem, image: string | undefined) => image && covers.set(itemId(item), image);
  const report = () => !isStale() && covers.size && onCovers(new Map(covers));

  for (const item of composers) add(item, pictures.artists.get(item.title));
  for (const item of recordings) add(item, pictures.recordings.get(item.title));
  report();
  // Each such search takes Roon seconds, so only the best match of a search gets one.
  const [top] = items;
  if (list.title === "Search" && composers.includes(top) && !covers.has(itemId(top)) && !isStale()) {
    add(top, await artistPicture(api, top.title));
    report();
  }
  for (const [index, item] of works.entries()) {
    add(item, await session.cover(item, list.level, ({ title }) => pictures.recordings.get(title), hasMoved));
    if (hasMoved()) break;
    if (index % 10 === 9) report();
  }
  report();
}
