import { isTokenPassModel } from "../catalog";
import { availableModels } from "../services/models";

type Input = {
  /** Filter by provider, model name, or model ID. Omit to browse pinned models first. */
  query?: string;
  /** Only show routes that cannot fall back to paid Gateway credits. */
  tokenPassOnly?: boolean;
  /** Start at the nextOffset returned by a previous page. */
  offset?: number;
};

const pageSize = 20;

/** Find accessible language models. Use the returned IDs verbatim, including any token-pass/ prefix. */
export default async function listModels({ query = "", tokenPassOnly = false, offset = 0 }: Input) {
  const { models } = await availableModels();
  const terms = query
    .toLowerCase()
    .split(/[\s/_.-]+/)
    .filter(Boolean);
  const matches = models.filter(({ id, title }) => {
    if (tokenPassOnly && !isTokenPassModel(id)) return false;
    const text = (id + " " + title).toLowerCase();
    return terms.every((term) => text.includes(term));
  });
  const start = Math.max(0, Math.trunc(offset));
  const end = start + pageSize;
  return {
    total: matches.length,
    models: matches.slice(start, end).map(({ id, title }) => ({ id, title })),
    nextOffset: end < matches.length ? end : null,
  };
}
