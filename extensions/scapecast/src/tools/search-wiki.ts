import { searchWiki } from "../lib/wiki";

type Input = {
  /** What to search the OSRS Wiki for: a page name ("Zulrah") or keywords from the question ("zanaris access"). */
  query: string;
};

export default async function tool(input: Input) {
  const pages = await searchWiki(input.query);
  return pages.slice(0, 8).map((page) => ({
    title: page.title,
    url: page.url,
    intro: page.intro,
    matchedText: page.snippet.replace(/\*\*/g, "").replace(/\\(.)/g, "$1"),
  }));
}
