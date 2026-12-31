export const DOCS_URL = 'https://docs.netlify.com';

export const DOC_KINDS = [
  'Overview',
  'Get Started',
  'Guide',
  'Framework Guide',
  'Configuration',
  'API',
  'Local Development',
  'Logs',
  'Limits',
  'Usage & Billing',
  'Troubleshooting',
] as const;
export type DocKind = (typeof DOC_KINDS)[number];

export interface DocPage {
  url: string;
  title: string;
  description?: string;
  group: string;
  area?: string;
  kind: DocKind;
  breadcrumb: string;
}

const GROUPS: Record<string, string> = {
  start: 'Start',
  build: 'Build',
  deploy: 'Deploy',
  manage: 'Manage',
  extend: 'Extend',
  'api-and-cli-guides': 'API & CLI',
  resources: 'Resources',
};
export const DOC_GROUPS = Object.values(GROUPS);

const AREAS: Record<string, string> = {
  'start/core-concepts': 'Core Concepts',
  'start/new-netlify-experience': 'New Netlify Experience',
  'start/quickstarts': 'Quickstarts',
  'build/ai-gateway': 'AI Gateway',
  'build/async-workloads': 'Async Workloads',
  'build/build-with-ai': 'Build with AI',
  'build/caching': 'Caching',
  'build/configure-builds': 'Configure Builds',
  'build/data-and-storage': 'Data & Storage',
  'build/edge-functions': 'Edge Functions',
  'build/environment-variables': 'Environment Variables',
  'build/frameworks': 'Frameworks',
  'build/functions': 'Functions',
  'build/git-workflows': 'Git Workflows',
  'build/image-cdn': 'Image CDN',
  'build/post-processing': 'Post Processing',
  'build/server': 'Server',
  'deploy/deploy-types': 'Deploy Types',
  'deploy/manage-deploys': 'Manage Deploys',
  'deploy/review-deploys': 'Review Deploys',
  'manage/billing': 'Billing',
  'manage/domains': 'Domains',
  'manage/forms': 'Forms',
  'manage/monitoring': 'Monitoring',
  'manage/preview-servers': 'Preview Servers',
  'manage/projects': 'Projects',
  'manage/routing': 'Routing',
  'manage/security': 'Security',
  'manage/support': 'Support',
  'manage/visual-editor': 'Visual Editor',
  'manage/workspaces-and-account': 'Workspaces & Account',
  'extend/building-code-agents': 'Building Code Agents',
  'extend/develop-and-share': 'Develop & Share',
  'extend/install-and-use': 'Install & Use',
  'api-and-cli-guides/api-guides': 'API Guides',
  'api-and-cli-guides/cli-guides': 'CLI Guides',
  'resources/checklists': 'Checklists',
  'resources/migrate': 'Migration',
  'resources/troubleshooting': 'Troubleshooting',
  'resources/prompt-templates': 'Prompt Templates',
  'resources/snippets': 'Snippets',
};

const KIND_RULES_FIRST_MATCH: [
  DocKind,
  (slug: string, folders: string[]) => boolean,
][] = [
  ['Overview', (slug) => slug === 'overview' || slug.endsWith('-overview')],
  ['Troubleshooting', (slug) => slug.includes('troubleshoot')],
  [
    'Get Started',
    (slug) => /(^|-)(get-started|getting-started|quickstart)(-|$)/.test(slug),
  ],
  ['Limits', (slug) => /(^|-)(limits|limitations)$/.test(slug)],
  [
    'Usage & Billing',
    (slug) =>
      /usage-and-billing|billing-and-usage|plans-and-pricing/.test(slug),
  ],
  ['Logs', (slug) => /(^|-)logs?$|^log-drains$/.test(slug)],
  ['Local Development', (slug) => /local-development|locally$/.test(slug)],
  ['Configuration', (slug) => /(^|-)configuration$/.test(slug)],
  ['API', (slug) => /^apis?(-for-|$)|-api$/.test(slug)],
  [
    'Framework Guide',
    (slug, folders) =>
      slug === 'framework-setup' ||
      folders.some((f) => f === 'frameworks' || f === 'framework-setup-guides'),
  ],
];

const SPELLINGS: Record<string, string> = Object.fromEntries(
  [
    'ai',
    'api',
    'cdn',
    'cli',
    'cms',
    'dns',
    'faq',
    'https',
    'mcp',
    'saml',
    'scim',
    'sdk',
    'sso',
    'ssl',
    'url',
    'vs',
  ]
    .map((w) => [w, w.toUpperCase()])
    .concat([
      ['ipv6', 'IPv6'],
      ['vscode', 'VS Code'],
      ['github', 'GitHub'],
      ['gitlab', 'GitLab'],
      ['nextjs', 'Next.js'],
      ['netlify', 'Netlify'],
      ['http', 'HTTP'],
    ]),
);

function humanize(slug: string): string {
  const title = slug
    .split('-')
    .map((w) => SPELLINGS[w] ?? w)
    .join(' ');
  return title.charAt(0).toUpperCase() + title.slice(1);
}

function docPath(url: string): string[] {
  const parts = new URL(url).pathname.split('/').filter(Boolean);
  if (parts.length === 0) return ['start'];
  return parts[0] in GROUPS ? parts : ['resources', ...parts];
}

function titleFromUrl(url: string): string {
  const parts = new URL(url).pathname.split('/').filter(Boolean);
  const last = parts.at(-1);
  if (!last) return 'Netlify Docs';
  if (last === 'overview' && parts.length > 1)
    return `${humanize(parts.at(-2)!)} overview`;
  return humanize(last);
}

export function docPage({
  url,
  title,
  description,
}: {
  url: string;
  title: string;
  description?: string;
}): DocPage {
  const parts = docPath(url);
  const group = GROUPS[parts[0]];
  const areaKey = `${parts[0]}/${parts[1]}`;
  const inArea = parts.length > 2 || areaKey in AREAS;
  const area = inArea ? (AREAS[areaKey] ?? humanize(parts[1])) : undefined;
  const slug = parts.at(-1)!;
  const folders = parts.slice(1, -1);
  const isRoot = parts.length === 1 || (inArea && parts.length === 2);
  const kind: DocKind = isRoot
    ? 'Overview'
    : (KIND_RULES_FIRST_MATCH.find(([, test]) => test(slug, folders))?.[0] ??
      'Guide');
  return {
    url,
    title: title.replace(/^Netlify\s+(?=\S)/, ''),
    description,
    group,
    area,
    kind,
    breadcrumb: inArea ? parts.slice(2, -1).map(humanize).join(' › ') : '',
  };
}

export function parseBookmarks(json: string | undefined): DocPage[] {
  const saved: { url: string; title: string; description?: string }[] = json
    ? JSON.parse(json)
    : [];
  return saved.map(({ url, title, description }) =>
    docPage({ url, title, description }),
  );
}

export function areaTitle(page: Pick<DocPage, 'group' | 'area'>): string {
  return page.area ? `${page.group} › ${page.area}` : page.group;
}

export function isAreaOverview(page: DocPage): boolean {
  return page.kind === 'Overview' && page.breadcrumb === '';
}

function canonicalUrl(url: string): string {
  return url.replace(/\.md$/, '/').replace(/\/?$/, '/');
}

/**
 * Builds the docs search index from docs.netlify.com's llms.txt (curated titles and
 * descriptions) and sitemap (every live page; llms.txt also lists some old URLs that
 * now redirect, so only sitemap URLs are kept). The docs site's own search (Pagefind) runs
 * in the browser through WebAssembly, so it isn't usable from an extension.
 */
export function buildDocsIndex(llmsTxt: string, sitemapXml: string): DocPage[] {
  const curated = new Map<string, { title: string; description?: string }>();
  for (const line of llmsTxt.split('\n')) {
    const entry = line.match(
      /^- \[([^\]]+)\]\((https:\/\/docs\.netlify\.com[^)]*)\)(?::\s*(.*))?/,
    );
    if (entry)
      curated.set(canonicalUrl(entry[2]), {
        title: entry[1],
        description: entry[3]?.trim() || undefined,
      });
  }

  const pages = new Map<string, DocPage>();
  for (const [, loc] of sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const url = canonicalUrl(loc.trim());
    pages.set(
      url,
      docPage({ url, ...(curated.get(url) ?? { title: titleFromUrl(url) }) }),
    );
  }
  return [...pages.values()];
}

const SYNONYMS = new Map<string, string[]>(
  Object.entries({
    env: ['environment'],
    envs: ['environment'],
    var: ['variable'],
    vars: ['variable'],
    rollback: ['rollback', 'publish', 'restore'],
    ssl: ['https', 'certificate'],
    lambda: ['function'],
    fn: ['function'],
    db: ['database'],
    repo: ['repository', 'git'],
  }),
);

const STOPWORDS = new Set(['netlify', 'docs']);

function queryForms(query: string): string[][] {
  const all = query.toLowerCase().split(/\s+/).filter(Boolean);
  const kept = all.filter((w) => !STOPWORDS.has(w));
  return (kept.length ? kept : all).map((w) => [w, ...(SYNONYMS.get(w) ?? [])]);
}

function areaWords(area: string): string[] {
  return area
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w && w !== 'with');
}

function names(forms: string[], areaWord: string): boolean {
  return forms.some(
    (f) => areaWord === f || (f.length >= 3 && areaWord.startsWith(f)),
  );
}

export function queryNamesArea(area: string, query: string): boolean {
  const words = queryForms(query);
  if (words.map(([w]) => w).join(' ').length < 3) return false;
  const aw = areaWords(area);
  return words.every((forms) => aw.some((a) => names(forms, a)));
}

export function rankDocs(
  pages: DocPage[],
  query: string,
  limit: number,
): DocPage[] {
  const words = queryForms(query);
  if (words.length === 0) return [];
  const phrase = words.map(([w]) => w).join(' ');
  return pages
    .map((page) => {
      const title = page.title.toLowerCase();
      const rest =
        `${page.description ?? ''} ${page.area ?? ''} ${page.breadcrumb} ${page.url}`.toLowerCase();
      let score = 0;
      for (const forms of words) {
        if (forms.some((f) => title.includes(f))) score += 3;
        else if (forms.some((f) => rest.includes(f))) score += 1;
        else return { page, score: 0 };
      }
      if (title === phrase || title === query.toLowerCase().trim()) score += 5;
      if (page.description) score += 0.5;
      if (page.area) {
        const aw = areaWords(page.area);
        const namesArea = queryNamesArea(page.area, query);
        if (aw.every((a) => words.some((forms) => names(forms, a)))) {
          score += 8 + 2 * aw.length;
          if (namesArea && isAreaOverview(page)) score += 6;
        } else if (namesArea) {
          score += 5;
        }
      }
      return { page, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((r) => r.page);
}

/** A search result: a page, and the section whose text matched when its title didn't. */
export interface DocHit {
  page: DocPage;
  section?: { heading: string; anchor: string; snippet: string };
}

export interface DocRow extends DocHit {
  subtitle: string;
  disambiguated?: boolean;
}

export interface DocSection {
  title: string;
  rows: DocRow[];
}

const placeSubtitle = (page: DocPage) =>
  page.breadcrumb || page.description || '';

export function sectionsByArea(hits: DocHit[]): DocSection[] {
  const byArea = new Map<string, DocRow[]>();
  for (const hit of hits) {
    const key = areaTitle(hit.page);
    const subtitle = hit.section
      ? [hit.section.heading && `§ ${hit.section.heading}`, hit.section.snippet]
          .filter(Boolean)
          .join(' — ')
      : placeSubtitle(hit.page);
    byArea.set(key, [...(byArea.get(key) ?? []), { ...hit, subtitle }]);
  }
  return [...byArea].map(([title, rows]) => ({
    title,
    rows: markLookalikes(rows),
  }));
}

export function distinctRows(
  pages: DocPage[],
  subtitle: (page: DocPage) => string,
): DocRow[] {
  return markLookalikes(
    pages.map((page) => ({ page, subtitle: subtitle(page) })),
  );
}

/** Rows with one title and one subtitle in a section show their path instead. */
function markLookalikes(rows: DocRow[]): DocRow[] {
  const seen = new Map<string, number>();
  for (const r of rows) {
    const key = `${r.page.title}\n${r.subtitle}`;
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  return rows.map((r) =>
    (seen.get(`${r.page.title}\n${r.subtitle}`) ?? 0) > 1
      ? { ...r, subtitle: new URL(r.page.url).pathname, disambiguated: true }
      : r,
  );
}

export interface DocArea {
  group: string;
  area?: string;
  title: string;
  pages: DocPage[];
}

export function docAreas(pages: DocPage[]): DocArea[] {
  const byArea = new Map<string, DocArea>();
  for (const page of pages) {
    const title = areaTitle(page);
    const entry = byArea.get(title) ?? {
      group: page.group,
      area: page.area,
      title,
      pages: [],
    };
    entry.pages.push(page);
    byArea.set(title, entry);
  }
  const kindOrder = (p: DocPage) =>
    isAreaOverview(p) ? -1 : DOC_KINDS.indexOf(p.kind);
  return [...byArea.values()]
    .map((a) => ({
      ...a,
      pages: [...a.pages].sort(
        (x, y) =>
          kindOrder(x) - kindOrder(y) ||
          x.breadcrumb.localeCompare(y.breadcrumb) ||
          x.title.localeCompare(y.title),
      ),
    }))
    .sort(
      (a, b) =>
        DOC_GROUPS.indexOf(a.group) - DOC_GROUPS.indexOf(b.group) ||
        Number(!a.area) - Number(!b.area) ||
        a.title.localeCompare(b.title),
    );
}

export async function fetchDocsIndex(): Promise<DocPage[]> {
  const [llms, sitemap] = await Promise.all(
    ['/llms.txt', '/sitemap-0.xml'].map(async (p) => {
      const res = await fetch(DOCS_URL + p);
      if (!res.ok)
        throw new Error(`docs.netlify.com${p} returned ${res.status}`);
      return res.text();
    }),
  );
  return buildDocsIndex(llms, sitemap);
}

/** Every docs page except the homepage has a Markdown twin at its URL with `.md`. */
export function markdownUrl(pageUrl: string): string | undefined {
  const url = new URL(pageUrl);
  if (url.origin !== DOCS_URL || url.pathname === '/') return undefined;
  url.pathname = url.pathname.replace(/\/$/, '') + '.md';
  url.hash = '';
  return url.href;
}

export async function fetchDocMarkdown(
  pageUrl: string,
): Promise<string | undefined> {
  const url = markdownUrl(pageUrl);
  if (!url) return undefined;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} returned ${res.status}`);
  return res.text();
}

export function previewMarkdown(
  markdown: string,
  pageUrl: string,
  maxChars = 1500,
): string {
  const body = markdown
    .replace(/^---\n[\s\S]*?\n---\n/, '')
    .replace(/^\s*> For the complete documentation index[^\n]*\n/, '')
    .split(/(^```[\s\S]*?^```)/m)
    .map((part, i) =>
      i % 2
        ? part
        : part
            .replace(/^[ \t]*<\/?[a-z][^>]*>[ \t]*$/gim, '')
            .replace(/\n{3,}/g, '\n\n'),
    )
    .join('')
    .replace(/\]\((\/[^)]*)\)/g, `](${DOCS_URL}$1)`)
    .replace(/\]\((#[^)]*)\)/g, `](${pageUrl.replace(/#.*$/, '')}$1)`)
    .trim();
  if (body.length <= maxChars) return body;

  const breaks = paragraphBreaks(body);
  const cut =
    breaks.filter((i) => i <= maxChars).at(-1) ?? breaks[0] ?? maxChars;
  return `${dropTrailingHeadings(body.slice(0, cut)).trimEnd()}\n\n…`;
}

function paragraphBreaks(markdown: string): number[] {
  const breaks: number[] = [];
  let inCode = false;
  for (const match of markdown.matchAll(/\n\n|^```/gm)) {
    if (match[0] === '```') inCode = !inCode;
    else if (!inCode) breaks.push(match.index);
  }
  return breaks;
}

function dropTrailingHeadings(markdown: string): string {
  return markdown.replace(/(\n\n#{1,6} [^\n]*)+$/, '');
}
