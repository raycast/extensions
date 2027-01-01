import { DocHit, DocPage, markdownUrl, rankDocs } from './docs';

/** One heading's part of a page. The text before the first heading has an empty heading and anchor. */
export type BodySection = [heading: string, anchor: string, text: string];

export interface BodyPage {
  etag?: string;
  title?: string;
  description?: string;
  sections: BodySection[];
}

/**
 * Every docs page's text, parsed from its Markdown twin and keyed by page URL. `refreshedAt` is
 * when every page last answered; a crawl with failures keeps the old time so the next one retries.
 */
export interface BodyCorpus {
  refreshedAt: number;
  pages: Record<string, BodyPage>;
}

/** Shorthand people type for words the docs spell out. */
const ABBREVIATIONS: Record<string, string[]> = {
  env: ['environment'],
  envs: ['environment'],
  var: ['variable'],
  vars: ['variable'],
  ssl: ['https', 'certificate'],
  lambda: ['function'],
  fn: ['function'],
  db: ['database'],
  repo: ['repository'],
};

const STOP = new Set(
  'a an and are as at be by can do does for from how i if in into is it its my not of on or so that the then this to too was what when where which why will with you your netlify docs'.split(
    ' ',
  ),
);

function stem(word: string): string {
  if (/\d/.test(word)) return word.replace(/^(\d+)s$/, '$1');
  if (word.length <= 3) return word;
  return word
    .replace(/(ies|ied)$/, 'i')
    .replace(/sses$/, 'ss')
    .replace(/([^s])s$/, '$1')
    .replace(/(ing|ed)$/, (m, _s, at: number) => (at >= 3 ? '' : m))
    .replace(/(ation|ion|ment|ness|able|ible)$/, (m, _s, at: number) =>
      at >= 4 ? '' : m,
    )
    .replace(/e$/, '')
    .replace(/y$/, 'i');
}

const words = (text: string) => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];

const stems = new Map<string, string>();

const tokens = (text: string) =>
  words(text)
    .filter((w) => !STOP.has(w))
    .map((w) => {
      let s = stems.get(w);
      if (s === undefined) stems.set(w, (s = stem(w)));
      return s;
    });

/** GitHub-style heading ids, as docs.netlify.com renders them: repeated headings get -1, -2... */
function slugger() {
  const seen = new Map<string, number>();
  return (heading: string) => {
    const base = heading
      .toLowerCase()
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/\s/g, '-');
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return n ? `${base}-${n}` : base;
  };
}

/** Headings in the Markdown twins that the site renders as asides or components, not as anchors. */
const NOT_A_HEADING = /^(Tip|Note|Important|Caution|Warning)\b|Component:$/i;

function headings(markdown: string) {
  const slug = slugger();
  let inCode = false;
  return markdown.split('\n').map((line) => {
    if (/^\s*```/.test(line)) inCode = !inCode;
    const h = !inCode && line.match(/^#{1,6}\s+(.*)$/);
    if (!h || NOT_A_HEADING.test(h[1].trim())) return undefined;
    const heading = h[1]
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/[*`]/g, '')
      .trim();
    return { heading, anchor: slug(heading) };
  });
}

function frontMatter(markdown: string) {
  const block = markdown.match(/^---\n([\s\S]*?)\n---\n/);
  const field = (key: string) =>
    block?.[1].match(new RegExp(`^${key}:\\s*["']?(.*?)["']?\\s*$`, 'm'))?.[1];
  return {
    length: block?.[0].length ?? 0,
    title: field('title'),
    description: field('description'),
  };
}

export function parseDocMarkdown(markdown: string): Omit<BodyPage, 'etag'> {
  const fm = frontMatter(markdown);
  const lines = markdown.slice(fm.length).split('\n');
  const marks = headings(markdown.slice(fm.length));
  const sections: BodySection[] = [['', '', '']];
  lines.forEach((line, i) => {
    const mark = marks[i];
    if (mark) sections.push([mark.heading, mark.anchor, '']);
    else sections[sections.length - 1][2] += `${line}\n`;
  });
  return {
    title: fm.title,
    description: fm.description,
    sections: sections
      .map(([heading, anchor, text]): BodySection => [
        heading,
        anchor,
        text
          .replace(/^\s*> For the complete documentation index[^\n]*\n/, '')
          .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
          .replace(/\]\([^)]*\)/g, ']')
          .replace(/<[^>\n]+>/g, ' ')
          .replace(/[`*[\]#>|]/g, ' ')
          .replace(/[ \t]+/g, ' ')
          .replace(/\n\s*\n+/g, '\n')
          .trim(),
      ])
      .filter(([heading, , text]) => heading || text),
  };
}

/** The Markdown from the heading with this anchor on, or all of it when no heading has it. */
export function markdownFromAnchor(markdown: string, anchor?: string): string {
  if (!anchor) return markdown;
  const at = headings(markdown).findIndex((h) => h?.anchor === anchor);
  return at < 0 ? markdown : markdown.split('\n').slice(at).join('\n');
}

const CHECKPOINT_EVERY = 100;

/**
 * Fetches every page's Markdown twin, asking only for pages that changed since `previous`
 * (If-None-Match with the stored ETag). A page that fails keeps its previous entry, so a failed or
 * partial crawl never loses what was there; pages gone from the sitemap are dropped.
 * `checkpoint` gets the merged corpus every 100 pages, so a crawl cut short still leaves its work.
 */
export async function crawlCorpus(
  pages: DocPage[],
  previous: BodyCorpus | undefined,
  {
    fetch: get = fetch,
    concurrency = 8,
    onProgress,
    checkpoint,
  }: {
    fetch?: typeof fetch;
    concurrency?: number;
    onProgress?: (done: number, total: number) => void;
    checkpoint?: (corpus: BodyCorpus) => void;
  } = {},
): Promise<{ corpus: BodyCorpus; changed: boolean; failed: number }> {
  const urls = pages.map((p) => p.url).filter((u) => markdownUrl(u));
  const kept = Object.fromEntries(
    urls.flatMap((u) => (previous?.pages[u] ? [[u, previous.pages[u]]] : [])),
  );
  const fresh: Record<string, BodyPage> = {};
  const merged = (refreshedAt: number): BodyCorpus => ({
    refreshedAt,
    pages: { ...kept, ...fresh },
  });
  let next = 0;
  let done = 0;
  let failed = 0;
  let changed = Object.keys(previous?.pages ?? {}).length !== urls.length;

  async function fetchPage(url: string) {
    const etag = previous?.pages[url]?.etag;
    const res = await get(markdownUrl(url)!, {
      headers: etag ? { 'If-None-Match': etag } : {},
    });
    if (res.status === 304) return;
    if (!res.ok) throw new Error(`${url} returned ${res.status}`);
    fresh[url] = {
      etag: res.headers.get('etag') ?? undefined,
      ...parseDocMarkdown(await res.text()),
    };
    changed = true;
  }

  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (next < urls.length) {
        const url = urls[next++];
        await fetchPage(url).catch(() => failed++);
        done++;
        onProgress?.(done, urls.length);
        if (done % CHECKPOINT_EVERY === 0 && done < urls.length)
          checkpoint?.(merged(previous?.refreshedAt ?? 0));
      }
    }),
  );
  const refreshedAt = failed ? (previous?.refreshedAt ?? 0) : Date.now();
  return { corpus: merged(refreshedAt), changed, failed };
}

// Each record is ~500 characters of one section, carrying its page's title, URL words and
// description and its heading, scored with BM25F. A page ranks by its best record, so "rollback
// deploy" matches the "Rollbacks" part of "Manage deploys" as one unit, not two scattered words.
const WEIGHTS = { title: 4, path: 2, description: 1.5, heading: 4, text: 1 };
const K1 = 1.2;
const B = 0.75;
const PASSAGE_CHARS = 500;

export interface BodyIndex {
  urls: string[];
  pages: BodyPage[];
  /** Per record: its page, its section and its text. */
  records: [page: number, section: number, text: string][];
  postings: Map<string, Map<number, number>>;
  lengths: number[];
  averageLength: number;
  vocabulary: string[];
}

function passages(text: string): string[] {
  const out = [''];
  for (const line of text.split('\n')) {
    const last = out[out.length - 1];
    if (last && last.length + line.length > PASSAGE_CHARS) out.push(line);
    else out[out.length - 1] = last ? `${last}\n${line}` : line;
  }
  return out;
}

export function buildBodyIndex(corpus: BodyCorpus): BodyIndex {
  const urls = Object.keys(corpus.pages);
  const pages = Object.values(corpus.pages);
  const index: BodyIndex = {
    urls,
    pages,
    records: [],
    postings: new Map(),
    lengths: [],
    averageLength: 0,
    vocabulary: [],
  };
  const add = (record: number, terms: string[], weight: number) => {
    let length = 0;
    for (const t of terms) {
      let posting = index.postings.get(t);
      if (!posting) index.postings.set(t, (posting = new Map()));
      posting.set(record, (posting.get(record) ?? 0) + weight);
      length += weight;
    }
    return length;
  };
  pages.forEach((page, p) => {
    const title = tokens(page.title ?? '');
    const path = tokens(new URL(urls[p]).pathname.replace(/[-/]/g, ' '));
    const description = tokens(page.description ?? '');
    page.sections.forEach(([heading, , text], s) => {
      const headingTerms = tokens(heading);
      for (const passage of passages(text)) {
        const r = index.records.length;
        index.records.push([p, s, passage]);
        index.lengths.push(
          add(r, title, WEIGHTS.title) +
            add(r, path, WEIGHTS.path) +
            add(r, description, WEIGHTS.description) +
            add(r, headingTerms, WEIGHTS.heading) +
            add(r, tokens(passage), WEIGHTS.text),
        );
      }
    });
  });
  index.averageLength =
    index.lengths.reduce((a, b) => a + b, 0) / (index.lengths.length || 1);
  index.vocabulary = [...index.postings.keys()].sort();
  return index;
}

/** A word matches if any of its forms does; the last word also matches as a prefix while typing. */
function queryTerms(index: BodyIndex, query: string): string[][] {
  const raw = words(query).filter((w) => !STOP.has(w));
  return raw.map((word, i) => {
    const forms = new Set(
      [
        word,
        ...(Object.hasOwn(ABBREVIATIONS, word) ? ABBREVIATIONS[word] : []),
      ].map(stem),
    );
    if (i === raw.length - 1 && word.length >= 3)
      for (const v of index.vocabulary) if (v.startsWith(word)) forms.add(v);
    return [...forms].filter((f) => index.postings.has(f));
  });
}

function scoreRecords(index: BodyIndex, terms: string[][]) {
  const n = index.records.length;
  const scores = new Map<number, { score: number; matched: number }>();
  for (const forms of terms) {
    const best = new Map<number, number>();
    for (const form of forms) {
      const posting = index.postings.get(form)!;
      const idf = Math.log(1 + (n - posting.size + 0.5) / (posting.size + 0.5));
      for (const [r, tf] of posting) {
        const norm = 1 - B + (B * index.lengths[r]) / index.averageLength;
        const v = idf * ((tf * (K1 + 1)) / (tf + K1 * norm));
        if (v > (best.get(r) ?? 0)) best.set(r, v);
      }
    }
    for (const [r, v] of best) {
      const s = scores.get(r) ?? { score: 0, matched: 0 };
      scores.set(r, { score: s.score + v, matched: s.matched + 1 });
    }
  }
  return scores;
}

/** The sentence with the most query words: why the row matched. */
function snippet(text: string, terms: string[][]): string {
  const hits = (sentence: string) => {
    const ts = new Set(tokens(sentence));
    return terms.filter((forms) => forms.some((f) => ts.has(f))).length;
  };
  const sentences = text
    .split(/(?<=[.!?:])\s+|\n/)
    .filter((s) => s.length > 20);
  let best = sentences[0] ?? text;
  let most = -1;
  for (const s of sentences) {
    const n = hits(s);
    if (n > most) [best, most] = [s, n];
  }
  return best.length > 160
    ? `${best.slice(0, 157).replace(/\s\S*$/, '')}…`
    : best;
}

/** Title search's top three keep their lead: a page it ranks first gets 10, then 7, then 4. */
const TITLE_PRIOR = [10, 7, 4];

/**
 * Ranks `pages` by their text when the body index is there, or exactly as `rankDocs` without it.
 * A page the title search doesn't find comes with the section that matched.
 */
export function searchDocs(
  pages: DocPage[],
  query: string,
  limit: number,
  index?: BodyIndex,
): DocHit[] {
  const byTitle = rankDocs(pages, query, limit);
  if (!index) return byTitle.map((page) => ({ page }));

  const terms = queryTerms(index, query);
  if (terms.length === 0) return byTitle.map((page) => ({ page }));

  const results = new Map<
    string,
    { page: DocPage; score: number; record?: number }
  >(byTitle.map((page, i) => [page.url, { page, score: TITLE_PRIOR[i] ?? 0 }]));

  const inScope = new Map(pages.map((p) => [p.url, p]));
  const bestPerPage = new Map<number, { score: number; record: number }>();
  for (const [r, { score, matched }] of scoreRecords(index, terms)) {
    const coverage = matched / terms.length;
    const v = score * coverage * coverage;
    const p = index.records[r][0];
    if (v > (bestPerPage.get(p)?.score ?? -1))
      bestPerPage.set(p, { score: v, record: r });
  }
  for (const [p, { score, record }] of bestPerPage) {
    const url = index.urls[p];
    const page = inScope.get(url);
    if (!page) continue;
    const byTitleScore = results.get(url)?.score;
    results.set(url, {
      page,
      score: score + (byTitleScore ?? 0),
      record: byTitleScore === undefined ? record : undefined,
    });
  }
  return [...results.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ page, record }) => {
      if (record === undefined) return { page };
      const [p, s, text] = index.records[record];
      const [heading, anchor] = index.pages[p].sections[s];
      return {
        page,
        section: { heading, anchor, snippet: snippet(text, terms) },
      };
    });
}

/** The page URL with the matched section's anchor, which is where Open goes. */
export function hitUrl({ page, section }: DocHit): string {
  return section?.anchor ? `${page.url}#${section.anchor}` : page.url;
}
