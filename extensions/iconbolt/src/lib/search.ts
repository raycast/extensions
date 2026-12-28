import { Cache } from "@raycast/api";
import slugify from "slugify";
import { getJSON, offlineMessage } from "./api";
import { type IconRef, searchConfigAPIURL } from "./icons";
import { searchIcons as askServer, searchLimit } from "./search-server";

interface Server {
  host: string;
  key: string;
}

/** A page of results, with the search it belongs to. */
interface SearchPage {
  query: string;
  style: string;
  icons: IconRef[];
  /** How many icons there are on all pages. */
  total: number;
}

const cache = new Cache({ namespace: "search-server" });

/** The slugs of the website, whose search only knows names. */
const slug = (name: string) => slugify(name, { lower: true });

/** Loads a page as a list of one, as the pages loaded so far are put together. */
export const searchIcons =
  (query: string, style: string) =>
  async ({ page }: { page: number }) => {
    const offset = page * searchLimit;
    const { hits, estimatedTotalHits: total } = await search(query, style, offset);
    const icons = hits.map(({ name, iconset }) => ({ name, slug: slug(name), set: slug(iconset) }));
    const data: SearchPage[] = [{ query, style, icons, total }];
    // The total is an estimate, so an empty page ends the search as well.
    return { data, hasMore: hits.length > 0 && offset + hits.length < total };
  };

async function search(query: string, style: string, offset: number) {
  const ask = ({ host, key }: Server) =>
    askServer({ host, key, query, offset, style, signal: AbortSignal.timeout(10_000) });
  const known = cache.get("server");
  if (known) {
    try {
      return await ask(JSON.parse(known));
    } catch {
      // The key or address may have changed, so ask the website and try again.
    }
  }
  const server = await getJSON<Server>(searchConfigAPIURL);
  cache.set("server", JSON.stringify(server));
  try {
    return await ask(server);
  } catch (error) {
    // fetch fails with a TypeError or a timeout, neither fit to be shown.
    throw error instanceof TypeError || (error as Error).name === "TimeoutError" ? new Error(offlineMessage) : error;
  }
}
