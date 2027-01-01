import { randomUUID } from "node:crypto";

export type Hierarchy = "browse" | "albums" | "search" | "playlists" | "internet_radio";

export type BrowseItem = {
  title: string;
  subtitle?: string | null;
  image_key?: string | null;
  item_key?: string | null;
  hint?: string | null;
  input_prompt?: { prompt: string; action: string } | null;
};
export type BrowseList = {
  title: string;
  image_key?: string | null;
  subtitle?: string | null;
  count: number;
  level: number;
  hint?: string | null;
};
export type BrowseOptions = {
  hierarchy: Hierarchy;
  multi_session_key: string;
  zone_or_output_id?: string;
  item_key?: string;
  input?: string;
  pop_all?: boolean;
  pop_levels?: number;
};
export type BrowseResult = { action: string; list?: BrowseList; message?: string; is_error?: boolean };
export type LoadOptions = {
  hierarchy: Hierarchy;
  multi_session_key: string;
  // The current level when left out.
  level?: number;
  offset: number;
  count: number;
};
export type LoadResult = { items: BrowseItem[]; offset: number; list: BrowseList };
export type BrowseApi = {
  browse: (options: BrowseOptions) => Promise<BrowseResult>;
  load: (options: LoadOptions) => Promise<LoadResult>;
};

export const PAGE = 100;
// Roon answers 1000 items within milliseconds, but gave no answer to a request for 5000.
const LARGE_PAGE = 1000;

// Albums from streaming services name their artists as links such as "[[319098|Miles Davis]]".
const withoutLinks = (text: string) => text.replace(/\[\[\d+\|(.*?)\]\]/g, "$1");

// What the Roon library reports for requests that were open when the connection was replaced.
const LOST = "NetworkError";
// Enough for several shortcuts pressed during one search, since each of them takes the connection for a moment.
const REPEATS = 10;

// Roon keeps the browsing position on the server as a stack of levels. Raycast lets you go back without telling
// Roon, so before opening an item the stack is popped to the level that item was loaded from.
export class BrowseSession {
  // Unknown after an action, because Roon may close levels on its own then.
  private level: number | undefined = 0;
  // How often something was opened, for work in the background that has to stop then.
  opens = 0;
  private queue: Promise<unknown> = Promise.resolve();

  private api: BrowseApi;
  private hierarchy: Hierarchy;
  private zoneId: () => string | undefined;
  private key = `raycast-${randomUUID()}`;

  constructor(api: BrowseApi, hierarchy: Hierarchy, zoneId: () => string | undefined = () => undefined) {
    this.api = api;
    this.hierarchy = hierarchy;
    this.zoneId = zoneId;
  }

  // Requests share one position, so they must not overlap. Roon keeps the position when the connection is replaced,
  // so a task that was interrupted by that starts again.
  private inTurn<T>(task: () => Promise<T>, mayRepeat = () => true): Promise<T> {
    const run = async (repeats: number): Promise<T> => {
      try {
        return await task();
      } catch (error) {
        // Roon may have moved on all the same.
        this.level = undefined;
        const isLost = error instanceof Error && error.message === LOST;
        if (!isLost || !repeats || !mayRepeat()) throw error;
        return run(repeats - 1);
      }
    };
    const result = this.queue.then(() => run(REPEATS));
    this.queue = result.catch(() => undefined);
    return result;
  }

  private async send(options: Partial<BrowseOptions>): Promise<BrowseResult> {
    const result = await this.api.browse({
      hierarchy: this.hierarchy,
      multi_session_key: this.key,
      zone_or_output_id: this.zoneId(),
      ...options,
    });
    if (result.list) this.level = result.list.level;
    if (result.is_error) throw new Error(result.message ?? "Roon reported an error");
    return result;
  }

  private async popTo(level: number, options: Partial<BrowseOptions> = {}) {
    this.level ??= (
      await this.api.load({ hierarchy: this.hierarchy, multi_session_key: this.key, offset: 0, count: 1 })
    ).list.level;
    if (this.level > level) await this.send({ ...options, pop_levels: this.level - level });
  }

  private async page(level: number, offset: number, count = PAGE) {
    const options = { hierarchy: this.hierarchy, multi_session_key: this.key, level, offset, count };
    const { items } = await this.api.load(options);
    return items.map((item) => ({
      ...item,
      title: withoutLinks(item.title),
      ...(item.subtitle && { subtitle: withoutLinks(item.subtitle) }),
    }));
  }

  root(input?: string) {
    return this.inTurn<Opened>(async () => {
      const opened = withoutNoResults(await this.openWith({ pop_all: true, input }));
      // Roon's profile and display settings, which have nothing to play.
      return this.hierarchy === "browse" ? without(opened, (item) => item.title === "Settings") : opened;
    });
  }

  open(item: BrowseItem, from: number, input?: string) {
    this.opens++;
    return this.inTurn(async () => {
      await this.popTo(from);
      let opened = await this.openWith({ item_key: item.item_key ?? undefined, input });
      // Roon wraps an album or track from search in a list that holds only that album or track.
      for (let inner = onlyItem(opened.items); inner?.title === item.title; inner = onlyItem(opened.items)) {
        opened = await this.openWith({ item_key: inner.item_key ?? undefined });
      }
      return withoutForeignAlbums(withoutNoResults(opened));
    });
  }

  more(level: number, offset: number) {
    return this.inTurn(() => this.page(level, offset));
  }

  async rest(list: BrowseList, offset: number) {
    const items: BrowseItem[] = [];
    while (offset + items.length < list.count) {
      const page = await this.inTurn(() => this.page(list.level, offset + items.length, LARGE_PAGE));
      if (!page.length) break;
      items.push(...page);
    }
    return items;
  }

  // The first picture found inside an item.
  cover(
    item: BrowseItem,
    from: number,
    pictureOf = (inner: BrowseItem) => inner.image_key ?? undefined,
    isStale = () => false,
  ) {
    return this.inTurn(async () => {
      if (isStale()) return undefined;
      await this.popTo(from);
      const { list } = await this.send({ item_key: item.item_key ?? undefined });
      const items = list ? await this.page(list.level, 0, 20) : [];
      return items.map(pictureOf).find(Boolean);
    });
  }

  // Runs an action of a playable item, which Roon offers one or more levels below it: the main one, or the one
  // asked for and no other. Returns its name. The zone is the one from the start, because in Automatic mode the
  // current one can change between the requests.
  play(item: BrowseItem, from: number, zoneId: string, wanted?: string) {
    const target = { zone_or_output_id: zoneId };
    // Repeating an action that Roon has already run would, for example, queue an album twice.
    let isSent = false;
    return this.inTurn(
      async () => {
        await this.popTo(from, target);
        let next: BrowseItem | undefined = item;
        for (let depth = 0; next && depth < 6; depth++) {
          isSent = next.hint === "action";
          const { list, items } = await this.openWith({ ...target, item_key: next.item_key ?? undefined });
          if (next.hint === "action") {
            this.level = undefined;
            return next.title;
          }
          if (!list) break;
          next = playAction(items, wanted);
        }
        throw new Error(wanted ? `Roon does not offer "${wanted}" here` : "Open this item and choose what to play");
      },
      () => !isSent,
    );
  }

  private async openWith(options: Partial<BrowseOptions>) {
    const { list, message } = await this.send(options);
    return { list, message, items: list ? await this.page(list.level, 0) : [] };
  }
}

// Every text gets a session of its own, because a new search in the same one would close the results that are still on
// screen. Searches wait for each other, and one that is outdated by the time its turn comes is not sent.
export function searcher(newSession: () => BrowseSession) {
  let previous: Promise<unknown> = Promise.resolve();
  return (text: string, isStale: () => boolean): Promise<Opened & { session?: BrowseSession }> => {
    const result = previous.then(async () => {
      if (isStale()) return { items: [] };
      const session = newSession();
      return { ...(await session.root(text)), session };
    });
    previous = result.catch(() => undefined);
    return result;
  };
}

export const itemId = ({ title, subtitle }: BrowseItem) => `${title}\n${subtitle ?? ""}`;

// Roon sends no picture for playlists, so each one gets that of its first track. Opening a playlist moves the
// position, so this has a session of its own, and finds the playlists again by name.
export async function playlistCovers(
  api: BrowseApi,
  onCovers: (covers: Map<string, string>) => void,
  isStale: () => boolean,
) {
  const session = new BrowseSession(api, "playlists");
  const { list, items } = await session.root();
  if (!list) return;
  const covers = new Map<string, string>();
  for (const [index, item] of [...items, ...(await session.rest(list, items.length))].entries()) {
    if (isStale()) return;
    const image = await session.cover(item, list.level).catch(() => undefined);
    if (image) covers.set(itemId(item), image);
    // In groups, because every report draws the list again.
    if (index % 10 === 9) onCovers(new Map(covers));
  }
  if (!isStale()) onCovers(covers);
}

type Opened = { list?: BrowseList; items: BrowseItem[] };

function without<T extends Opened>(opened: T, isUnwanted: (item: BrowseItem) => boolean): T {
  const items = opened.items.filter((item) => !isUnwanted(item));
  const removed = opened.items.length - items.length;
  if (!removed) return opened;
  return { ...opened, items, list: opened.list && { ...opened.list, count: opened.list.count - removed } };
}

// Roon answers with this entry when a list is empty. Real items have a hint.
const withoutNoResults = <T extends Opened>(opened: T) =>
  without(opened, (item) => item.title === "No Results" && !item.hint);

// For an artist without albums in the library, Roon may list every album in the library instead.
function withoutForeignAlbums<T extends Opened>(opened: T): T {
  if (opened.list?.subtitle !== "0 Albums") return opened;
  const items = opened.items.filter((item) => item.hint !== "list");
  return { ...opened, items, list: { ...opened.list, count: items.length } };
}

const onlyItem = (items: BrowseItem[]) =>
  items.length === 1 && items[0].item_key && items[0].hint !== "action" ? items[0] : undefined;

// Roon puts "Play Album" and the like first in a list, and "Play Now" among the choices below it.
// Artists and composers have no "Play Now", only "Shuffle" and "Start Radio". The only album of an artist is played instead,
// because a shuffled one begins somewhere in the middle of a work.
export function playAction(items: BrowseItem[], wanted?: string): BrowseItem | undefined {
  const playable = items.filter((item) => item.item_key && (item.hint === "action" || item.hint === "action_list"));
  const action = (title: string) => playable.find((item) => item.hint === "action" && item.title === title);
  // A track such as "Play Dead" has its artist as the subtitle.
  const first = playable[0]?.subtitle ? undefined : playable[0];
  const albums = items.filter((item) => item.item_key && item.hint === "list");
  if (first?.title === "Play Artist" && albums.length === 1 && wanted !== "Start Radio") return albums[0];
  if (wanted) {
    const choices = first?.hint === "action_list" && /^Play\b/.test(first.title) ? first : undefined;
    return action(wanted) ?? choices ?? onlyItem(items);
  }
  return (
    action("Play Now") ??
    action("Shuffle") ??
    (/^Play\b/.test(first?.title ?? "") ? first : undefined) ??
    onlyItem(items)
  );
}

// What to play for an item of this list. "Play Artist" on the page of an artist only shuffles, like the artist itself.
export const playedFor = (item: BrowseItem, items: BrowseItem[], wanted?: string) =>
  item.title === "Play Artist" && !item.subtitle ? (playAction(items, wanted) ?? item) : item;

// Roon has no "Add Next" and no "Queue" for artists and composers. What plays instead of an artist has both.
export function canQueue(item: BrowseItem, items: BrowseItem[]) {
  if (/^Play (Artist|Composer)$/.test(item.title) && !item.subtitle) return playedFor(item, items, "Queue") !== item;
  return !/^[\d,.]+ (Albums|Compositions?)$/.test(item.subtitle ?? "");
}

// What a keyboard gives for letters and marks that are more than a letter with an accent.
const TYPED: [RegExp, string][] = [
  [/[\u0300-\u036f]/g, ""],
  [/[‘’ʼ`]/g, "'"],
  [/[“”„«»]/g, '"'],
  [/[‐‑‒–—−]/g, "-"],
  [/ø/g, "o"],
  [/ł/g, "l"],
  [/[đð]/g, "d"],
  [/ı/g, "i"],
  [/ß/g, "ss"],
  [/æ/g, "ae"],
  [/œ/g, "oe"],
  [/þ/g, "th"],
];
export const plain = (text: string) =>
  TYPED.reduce((result, [letter, typed]) => result.replace(letter, typed), text.normalize("NFKD").toLowerCase());

// Every word has to occur. Items where a word of the title starts with the text come first.
export function filterItems(items: BrowseItem[], text: string): BrowseItem[] {
  const query = plain(text.trim());
  if (!query) return items;
  const words = query.split(/\s+/);
  const matches = items.filter((item) => {
    const target = plain(`${item.title} ${item.subtitle ?? ""}`);
    return words.every((word) => target.includes(word));
  });
  const leads = (item: BrowseItem) => ` ${plain(item.title)}`.includes(` ${query}`);
  return [...matches.filter(leads), ...matches.filter((item) => !leads(item))];
}
