// Hugging Face model search. No token needed: the public API allows 500 requests per 5 minutes.

export interface HfModel {
  id: string;
  downloads?: number;
  likes?: number;
  pipeline_tag?: string;
  lastModified?: string;
  tags?: string[];
}

const REPO = /^[A-Za-z0-9][\w.-]*\/[\w.-]+$/;
const NOT_MODEL_PAGES = new Set(["datasets", "spaces", "docs", "blog", "models", "collections", "papers"]);

// Turns whatever the user pasted into an "owner/name" repo id, or undefined for a plain search.
// Accepts: owner/name, huggingface.co and hf.co URLs (any sub-path, query or fragment),
// huggingface://?model=… and osaurus://open_from_hf?model=… links, and a trailing ":tag".
export function parseRepo(input: string): string | undefined {
  let text = input.trim();
  if (!text || /\s/.test(text)) return undefined;
  try {
    const url = new URL(text.includes("://") ? text : `https://${text}`);
    const model = url.searchParams.get("model");
    if (model) {
      text = model;
    } else if (/^(www\.)?(huggingface\.co|hf\.co)$/i.test(url.hostname)) {
      const [owner, name] = url.pathname.split("/").filter(Boolean);
      if (!owner || !name || NOT_MODEL_PAGES.has(owner)) return undefined;
      text = `${owner}/${name}`;
    }
  } catch {
    // not URL-shaped; test it as a bare repo id below
  }
  text = text.replace(/:[^/]*$/, "").replace(/\/$/, ""); // hf.co/owner/name:Q4_K_M, owner/name/
  return REPO.test(text) ? text : undefined;
}

export const huggingFaceUrl = (repo: string) => `https://huggingface.co/${repo}`;

// MLX models only: those are the ones Osaurus runs. An empty query lists the most downloaded.
export async function searchModels(query: string): Promise<HfModel[]> {
  const params = new URLSearchParams({ filter: "mlx", sort: "downloads", direction: "-1", limit: "50" });
  if (query.trim()) params.set("search", query.trim());
  const res = await fetch(`https://huggingface.co/api/models?${params}`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Hugging Face returned HTTP ${res.status}`);
  return (await res.json()) as HfModel[];
}

// One repo by id. Hugging Face answers 401 rather than 404 for a repo that doesn't exist.
export async function getModel(repo: string): Promise<HfModel | undefined> {
  const res = await fetch(`https://huggingface.co/api/models/${repo}`, { signal: AbortSignal.timeout(15_000) });
  if (res.status === 401 || res.status === 404) return undefined;
  if (!res.ok) throw new Error(`Hugging Face returned HTTP ${res.status}`);
  return (await res.json()) as HfModel;
}

// Bytes of weights a download fetches, or undefined when the repo doesn't say. The search API
// can't return sizes, so each repo costs its own requests. The first two are on the "resolvers"
// rate limit (3,000 per 5 minutes) rather than the API's 500: a sharded repo's index records the
// total, and a single-file repo's size is in the redirect's x-linked-size header. Other layouts
// (weights.safetensors, differently named shards) fall back to summing the file list from the API.
// Parameter count × dtype is no substitute: Hugging Face counts quantized weights unpacked, so it
// reads an 8-bit 27B model as ~100 GB.
export function getDownloadSize(repo: string): Promise<number | undefined> {
  // Memoized for the session, so a row that remounts or revalidates doesn't ask again. A failure
  // is forgotten, so the next lookup retries it.
  let size = sizes.get(repo);
  if (!size) {
    size = limit(() => fetchDownloadSize(repo));
    size.catch(() => sizes.delete(repo));
    sizes.set(repo, size);
  }
  return size;
}

const sizes = new Map<string, Promise<number | undefined>>();

// A search mounts up to 50 rows at once; this keeps their lookups to a few at a time. The newest
// waiter goes first, so typing a new search isn't stuck behind the previous search's rows. A
// finishing task hands its slot straight to a waiter, so a new caller can't slip in between.
const MAX_LOOKUPS = 6;
let active = 0;
const waiting: (() => void)[] = [];
async function limit<T>(task: () => Promise<T>): Promise<T> {
  if (active < MAX_LOOKUPS) active++;
  else await new Promise<void>((resolve) => waiting.push(resolve));
  try {
    return await task();
  } finally {
    const next = waiting.pop();
    if (next) next();
    else active--;
  }
}

async function fetchDownloadSize(repo: string): Promise<number | undefined> {
  const resolve = (file: string) => `https://huggingface.co/${repo}/resolve/main/${file}`;
  const index = await fetch(resolve("model.safetensors.index.json"), { signal: AbortSignal.timeout(15_000) });
  if (index.ok) {
    const total = ((await index.json()) as { metadata?: { total_size?: number } }).metadata?.total_size;
    if (typeof total === "number" && total > 0) return total;
  } else if (index.status !== 404) {
    throw new Error(`Hugging Face returned HTTP ${index.status}`);
  }
  const single = await fetch(resolve("model.safetensors"), {
    method: "HEAD",
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  });
  const size = Number(single.headers.get("x-linked-size"));
  if (size > 0) return size;
  const res = await fetch(`https://huggingface.co/api/models/${repo}?blobs=true`, {
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Hugging Face returned HTTP ${res.status}`);
  const files = ((await res.json()) as { siblings?: { rfilename: string; size?: number }[] }).siblings ?? [];
  const total = files.filter((f) => f.rfilename.endsWith(".safetensors")).reduce((sum, f) => sum + (f.size ?? 0), 0);
  return total > 0 ? total : undefined;
}

// Decimal units, as Hugging Face and Finder show sizes: 29,500,938,720 bytes is "29.5 GB".
export function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = Math.min(Math.floor(Math.log10(Math.max(bytes, 1)) / 3), units.length - 1);
  // Round first, then promote: 999,950,000 bytes is "1.0 GB", not "1000 MB".
  const round = (n: number) => (n >= 100 || i === 0 ? Math.round(n) : Math.round(n * 10) / 10);
  let value = round(bytes / 1000 ** i);
  if (value >= 1000 && i < units.length - 1) value = round(bytes / 1000 ** ++i);
  return `${i === 0 || value >= 100 ? value : value.toFixed(1)} ${units[i]}`;
}

// The Hugging Face search page for a query, filtered to MLX like our own search.
export const huggingFaceSearchUrl = (query: string) =>
  `https://huggingface.co/models?${new URLSearchParams({ library: "mlx", search: query.trim() })}`;

// The repo's README (its model card), YAML front matter included, with repo-relative paths made
// absolute so its images and links work wherever the Markdown ends up.
export async function getModelCard(repo: string): Promise<string | undefined> {
  const res = await fetch(`https://huggingface.co/${repo}/raw/main/README.md`, {
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 401 || res.status === 404) return undefined;
  if (!res.ok) throw new Error(`Hugging Face returned HTTP ${res.status}`);
  return absolutizeLinks(await res.text(), repo);
}

// For display: the front matter is metadata Hugging Face reads its tags from, not prose.
export const withoutFrontMatter = (card: string) => card.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();

// For display: Raycast draws images at full size, so a README banner overflows the pane. Raycast's
// raycast-height sets a fixed height (width follows), so badges and SVGs, already small, are left alone.
// A fixed height, not a true max: a small raster image gets scaled up to it.
export function capImageHeights(card: string): string {
  const sized = (url: string) => {
    // The query goes before any #fragment; data: URIs and SVGs/badges (already small) are left alone.
    const [path, fragment] = url.split(/(?=#)/);
    if (!/^https?:/i.test(url) || /\.svg$|shields\.io|\/badge/i.test(path.split("?")[0])) return url;
    return `${path}${path.includes("?") ? "&" : "?"}raycast-height=200${fragment ?? ""}`;
  };
  return card
    .replace(/(!\[[^\]]*\]\()([^)\s]+)/g, (_, pre, url) => pre + sized(url))
    .replace(/(<img\b[^>]*?\ssrc=)(["'])(.*?)\2/gi, (_, pre, q, url) => pre + q + sized(url) + q);
}

// README paths are relative to the repo, so they break anywhere but huggingface.co. Rewrites
// images to the raw file (resolve/) and links to the file page (blob/), in Markdown and HTML.
export function absolutizeLinks(card: string, repo: string): string {
  const absolute = (path: string, kind: "resolve" | "blob") => {
    if (/^([a-z][a-z\d+.-]*:|\/\/|#)/i.test(path)) return path; // already absolute, or an anchor
    if (path.startsWith("/")) return `https://huggingface.co${path}`;
    return `https://huggingface.co/${repo}/${kind}/main/${path.replace(/^\.\//, "")}`;
  };
  return card
    .replace(/(!\[[^\]]*\]\()([^)\s]+)/g, (_, pre, path) => pre + absolute(path, "resolve"))
    .replace(/((?<!!)\[[^\]]*\]\()([^)\s]+)/g, (_, pre, path) => pre + absolute(path, "blob"))
    .replace(/(<img\b[^>]*?\ssrc=)(["'])(.*?)\2/gi, (_, pre, q, path) => pre + q + absolute(path, "resolve") + q)
    .replace(/(<a\b[^>]*?\shref=)(["'])(.*?)\2/gi, (_, pre, q, path) => pre + q + absolute(path, "blob") + q)
    .replace(/^( {0,3}\[[^\]]+\]:\s*)(\S+)/gm, (_, pre, path) => pre + absolute(path, "blob")); // [ref]: path
}
