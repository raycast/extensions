import { fetchDocMarkdown, fetchDocsIndex } from '../utils/docs';
import { isStale, readCorpus, refreshCorpus } from '../utils/docs-body';
import {
  buildBodyIndex,
  markdownFromAnchor,
  searchDocs,
} from '../utils/docs-search';

const PAGES_WITH_CONTENT = 3;
const MAX_CONTENT_CHARS = 6000;

type Input = {
  /** Words to search the Netlify docs for, like "scheduled functions" or "rollback deploy" */
  query: string;
};

/**
 * Searches the text of every page on docs.netlify.com and returns the best matching pages, with the
 * Markdown of the top few. Each page says where it sits (group like "Build", area like "Server") and
 * what it is (kind like "Limits" or "API"), so two pages with one title, like the Functions and Edge
 * Functions "Environment variables" pages, can be told apart. When a page matched on its text rather
 * than its title, `heading`, `anchor` and `snippet` name the section that matched, and its content
 * starts there; link to it as `url#anchor`.
 */
export default async function ({ query }: Input) {
  const pages = await fetchDocsIndex();
  const cached = readCorpus();
  const corpus =
    cached && !isStale(cached)
      ? cached
      : await refreshCorpus(pages, cached).then(
          (result) => result.corpus,
          () => cached,
        );
  const hits = searchDocs(pages, query, 8, corpus && buildBodyIndex(corpus));
  return Promise.all(
    hits.map(
      async (
        { page: { url, title, description, group, area, kind }, section },
        i,
      ) => ({
        url,
        title,
        description,
        group,
        area,
        kind,
        heading: section?.heading,
        anchor: section?.anchor,
        snippet: section?.snippet,
        content:
          i < PAGES_WITH_CONTENT
            ? await fetchDocMarkdown(url)
                .then(
                  (md) =>
                    md &&
                    markdownFromAnchor(md, section?.anchor).slice(
                      0,
                      MAX_CONTENT_CHARS,
                    ),
                )
                .catch(() => undefined)
            : undefined,
      }),
    ),
  );
}
