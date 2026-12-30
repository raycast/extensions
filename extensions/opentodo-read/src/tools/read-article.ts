import { readApi } from "../connections";
import { brief } from "../lib/brief";
import { htmlToMarkdown } from "../lib/format";

type Input = {
  /** The article's ID. Reading marks a new article as started. The ID comes from get-todays-five or search-articles. */
  id: number;
};

const MAX = 40_000;

export default async function tool({ id }: Input) {
  const article = await readApi().article(id);
  const text = article.content ? htmlToMarkdown(article.content) : article.summary;
  return { ...brief(article), text: text.slice(0, MAX), shortened: text.length > MAX };
}
