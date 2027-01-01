import {
  type AssetCriteria,
  countAssets,
  findAssets,
  namedPeople,
  photosMatches,
  userAlbumsOrFail,
} from "../api/library";
import { type Filter, counted, localIso } from "../api/model";
import { MAX_ITEMS, fields, given, parseLimit, parseMediaType, parsePage, parseTaken } from "../ai/input";
import { type ToolItem, named, toolItems } from "../ai/items";
import { explained, toolError } from "../failure";

type Input = {
  /**
   * What to search for, as in the Search field of Photos: things and scenes ("sea", "dog", "receipt"),
   * places ("Rome"), the name of a person the user named, or text in the picture ("Wi-Fi"), in the
   * language Photos runs in. A filename (IMG_1234) or a date (2026-07) finds those too. Leave it out
   * for the latest items.
   */
  query?: string;
  /**
   * Only one kind of item: all, photos, videos, favorites, live, portraits, selfies, panoramas, slomo,
   * timelapse or screenshots.
   */
  mediaType?: string;
  /** Only the items in one of the user's albums: its name in Photos, or the id an error listed (album:12). */
  album?: string;
  /**
   * Only the items showing a person the user named in Photos: the name, the full name, or the id an
   * error listed (person:3).
   */
  person?: string;
  /**
   * Taken on or after, in the user's local time: a year (2026), a month (2026-06), a day (2026-06-01)
   * or a day and time (2026-12-10T18:00).
   */
  from?: string;
  /**
   * Taken on or before, in the user's local time: a year, month or day includes all of it
   * (2026-08-31 includes that whole day), a day and time includes that minute (2026-12-11T06:00
   * runs to 06:00:59).
   */
  to?: string;
  /** How many items to list, newest first: 1 to 100, 20 when left out. The matches are counted in full anyway. */
  limit?: string;
  /**
   * Which page of the matches to list, "limit" items a page: 1 (when left out) for the newest, 2 for
   * the next, and so on. Keep the same search and limit from page to page.
   */
  page?: string;
};

type SearchResult = {
  /** Every item in the library that matches. */
  total: number;
  /** How many items are listed: this page of the matches, newest first. */
  listed: number;
  limit: number;
  page: number;
  /** More items match after this page. */
  moreExist: boolean;
  /** The search as it ran: the album and person as Photos names them, the dates in local time. */
  searched: {
    query?: string;
    mediaType?: string;
    album?: string;
    person?: string;
    takenFrom?: string;
    takenBefore?: string;
  };
  items: ToolItem[];
  note?: string;
};

/** Photos' own search for the query: the UUIDs it found, its failures said with what to do. */
async function photosSearch(query: string): Promise<string[]> {
  try {
    return await photosMatches(query);
  } catch (error) {
    throw toolError(
      error,
      (message) => `Photos didn't answer the search (${message}). Try again, or open Photos once.`,
    );
  }
}

/**
 * A query that names a file or a date (`IMG_1234`, `IMG_1234.HEIC`, `2026-07`): one word with a
 * digit, `_` or `.`. Only such a query also matches filenames, as the command's does; for a word
 * ("sea") Photos' answer is the whole of it, so `Research.png` isn't counted as the sea.
 */
const namesAFile = (query: string) => !/\s/.test(query) && /[0-9_.]/.test(query);

/** What Ray reads after the list: nothing matched, the page is past the end, or how to get the rest. */
function noteOn(total: number, listed: number, limit: number, page: number, moreExist: boolean): string | undefined {
  if (total === 0) return "Nothing in the library matches this search.";
  const first = (page - 1) * limit + 1;
  if (listed === 0) {
    const fill = total === 1 ? "match fills" : "matches fill";
    return `Page ${page} is past the end: the ${total} ${fill} ${counted(Math.ceil(total / limit), "page")} of ${limit}.`;
  }
  if (!moreExist) return undefined;
  const last = first + listed - 1;
  const raise = limit < MAX_ITEMS ? `, or raise "limit" (up to ${MAX_ITEMS})` : "";
  return `Listed matches ${first}-${last} of ${total}, newest first. For the others, ask for "page" ${page + 1}${raise}: an action on every match needs every page.`;
}

/** Searches the Photos library as the Search Photos command does, with its filters and a date span. */
export default function tool(input: Input): Promise<SearchResult> {
  return explained(async () => {
    const ask = fields(input);
    const query = given(ask.query);
    const media = parseMediaType(ask.mediaType);
    const taken = parseTaken(ask.from, ask.to);
    const limit = parseLimit(ask.limit);
    const page = parsePage(ask.page);
    const albumName = given(ask.album);
    const personName = given(ask.person);
    const [album, person] = await Promise.all([
      albumName ? userAlbumsOrFail().then((albums) => named(albums, albumName, "album")) : undefined,
      personName ? namedPeople().then((people) => named(people, personName, "person")) : undefined,
    ]);
    const filters: Filter[] = [];
    if (media) filters.push({ type: "media", media });
    if (album) filters.push({ type: "album", id: album.id });
    if (person) filters.push({ type: "person", id: person.id });
    // Photos' own matches, and for a query that names a file or a date those too, as the command finds them.
    const criteria: AssetCriteria = {
      filter: filters,
      taken,
      ...(query ? { text: namesAFile(query) ? query : undefined, uuids: await photosSearch(query) } : {}),
    };
    const offset = (page - 1) * limit;
    const [assets, total] = await Promise.all([findAssets({ ...criteria, limit, offset }), countAssets(criteria)]);
    const moreExist = assets.length > 0 && offset + assets.length < total;
    return {
      total,
      listed: assets.length,
      limit,
      page,
      moreExist,
      searched: {
        query,
        mediaType: media,
        album: album?.title,
        person: person?.title,
        takenFrom: taken?.start && localIso(taken.start),
        takenBefore: taken?.end && localIso(taken.end),
      },
      items: await toolItems(assets),
      note: noteOn(total, assets.length, limit, page, moreExist),
    };
  });
}
