import { readApi } from "../connections";

type Input = {
  /** Words to find in what the user kept. Leave empty for the newest. */
  query?: string;
  /** A category path to search in, such as Tech/Databases. */
  category?: string;
};

export default async function tool({ query = "", category = "" }: Input) {
  const kept = await readApi().memory(query, category);
  return kept.slice(0, 30).map(({ id, title, source, url, category, keptAt, note, marks }) => ({
    id,
    title,
    source,
    url,
    category,
    keptAt,
    note,
    highlights: marks.map((mark) => ({ quote: mark.quote, note: mark.note })),
  }));
}
