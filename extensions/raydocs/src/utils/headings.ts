import { fullTextUrl } from "@/utils/constants";
import { fetchText } from "@/utils/fetch-text";
import { PageHeadings, parseHeadings } from "@/utils/search";
import { withCache } from "@raycast/utils";

const DAY = 24 * 60 * 60 * 1000;

/** The export is split into parts, each naming the next. Every part is under the first one's URL. */
const NEXT_PART = /^> Next part: (\S+)$/m;

/** The headings of every page. Kept for a day, because the export is over 1 MB. */
export const getHeadings = withCache(
  async (): Promise<PageHeadings[]> => {
    const parts: string[] = [];
    const seen = new Set<string>();
    let url: string | undefined = fullTextUrl;

    while (url?.startsWith(fullTextUrl) && !seen.has(url)) {
      seen.add(url);
      const part: string = await fetchText(url);
      parts.push(part);
      url = part.match(NEXT_PART)?.[1];
    }

    return parseHeadings(parts.join("\n"));
  },
  { maxAge: DAY, validate: (pages) => pages.length > 0 },
);
