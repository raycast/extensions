import { Link } from "@/types";
import { linksUrl, markdownUrl } from "@/utils/constants";
import { fetchText } from "@/utils/fetch-text";
import { toDocsUrl } from "@/utils/url";
import { logger } from "@chrismessina/raycast-logger";

const HEADING = /^#{1,6}\s+(.*)$/;
const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const LIST_LINK = /^\s*[-*+]\s+\[([^\]]*)\]\(([^)]+)\)/;

export async function getLinks(): Promise<Link[]> {
  const markdown = await fetchText(linksUrl);

  const links: Link[] = [];
  let sectionTitle: string | undefined;

  for (const line of markdown.split("\n")) {
    if (RULE.test(line)) {
      sectionTitle = undefined;
      continue;
    }

    const heading = line.match(HEADING);
    if (heading) {
      sectionTitle = heading[1].trim();
      continue;
    }

    const link = line.match(LIST_LINK);
    if (link) {
      links.push({
        id: link[2],
        sectionTitle,
        title: link[1],
        url: parseUrl(link[2]),
      });
    }
  }

  logger.log("[List] Table of contents loaded", {
    pages: links.length,
    sections: new Set(links.map((link) => link.sectionTitle)).size,
  });
  return links;
}

function parseUrl(url: string): Link["url"] {
  if (url.startsWith("http")) {
    return { path: url, markdown: url, external: true };
  }

  const markdown = `${markdownUrl}/${url}`;
  return { path: toDocsUrl(markdown), markdown, external: false };
}
