import { getWikiArticle } from "../lib/wiki";

type Input = {
  /** The exact page title, as returned by search-wiki, e.g. "Fairy ring" or "Dragon Slayer I". */
  title: string;
};

export default async function tool(input: Input) {
  const article = await getWikiArticle(input.title);
  if (!article) {
    throw new Error(`There's no OSRS Wiki page titled "${input.title}". Use search-wiki to find the right title.`);
  }
  return article;
}
