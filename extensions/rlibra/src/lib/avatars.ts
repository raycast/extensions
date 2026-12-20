import { Cache } from "@raycast/api";
import { fetch as undiciFetch } from "undici";

import { detectProxyUrl, getProxyAgent } from "./proxy";

const AVATAR_SIZE = 20;
const FETCH_SIZE = 40;
const REQUEST_TIMEOUT_MS = 5_000;
const MAX_AVATAR_BYTES = 512 * 1024;
const MAX_MEMORY_ENTRIES = 200;
const MAX_MEMORY_BYTES = 5 * 1024 * 1024;
const CONCURRENCY = 4;
const R2_HOST = "r2.2libra.com";

const cache = new Cache({ namespace: "rlibra-avatars" });
interface MemoryCacheEntry {
  value: string;
  bytes: number;
}

const memory = new Map<string, MemoryCacheEntry>();
let memoryBytes = 0;

function approximateBytes(value: string): number {
  return value.length * 2;
}

function deleteMemoryEntry(key: string): void {
  const entry = memory.get(key);
  if (!entry) return;
  memory.delete(key);
  memoryBytes = Math.max(0, memoryBytes - entry.bytes);
}

function getMemoryAvatar(key: string): string | undefined {
  const entry = memory.get(key);
  if (!entry) return undefined;
  memory.delete(key);
  memory.set(key, entry);
  return entry.value;
}

function setMemoryAvatar(key: string, value: string): void {
  deleteMemoryEntry(key);
  const bytes = approximateBytes(value);
  if (bytes > MAX_MEMORY_BYTES) return;

  memory.set(key, { value, bytes });
  memoryBytes += bytes;

  while (memory.size > MAX_MEMORY_ENTRIES || memoryBytes > MAX_MEMORY_BYTES) {
    const oldest = memory.keys().next().value;
    if (oldest === undefined) break;
    deleteMemoryEntry(oldest);
  }
}

function memoryKey(url: string, size: number): string {
  return size === AVATAR_SIZE ? url : `${size}:${url}`;
}

export function isAllowedAvatarUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      parsed.hostname === R2_HOST &&
      parsed.port === "" &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

function cacheKey(url: string, size: number): string {
  const encoded = Buffer.from(url).toString("base64url");
  return size === AVATAR_SIZE ? encoded : `${encoded}:${size}`;
}

function resizedAvatarUrl(url: string, size: number): string | undefined {
  if (!isAllowedAvatarUrl(url)) return undefined;
  const parsed = new URL(url);
  const fetchSize = Math.max(FETCH_SIZE, size * 2);
  return `https://${R2_HOST}/cdn-cgi/image/width=${fetchSize},height=${fetchSize},fit=cover,format=png/${parsed.toString()}`;
}

function toCircularDataUri(
  bytes: Buffer,
  contentType: string,
  size: number,
): string {
  const mime = contentType.split(";")[0]?.trim() || "image/png";
  const image = `data:${mime};base64,${bytes.toString("base64")}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><defs><clipPath id="avatar-circle"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}"/></clipPath></defs><image href="${image}" xlink:href="${image}" x="0" y="0" width="${size}" height="${size}" preserveAspectRatio="xMidYMid slice" clip-path="url(#avatar-circle)"/></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

interface ImagePayload {
  bytes: Buffer;
  contentType: string;
}

async function fetchOnce(
  url: string,
  proxyUrl: string | undefined,
  signal?: AbortSignal,
): Promise<ImagePayload | undefined> {
  if (!isAllowedAvatarUrl(url)) return undefined;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", onAbort, { once: true });
  }

  try {
    const response = await undiciFetch(url, {
      headers: { Accept: "image/*" },
      dispatcher: proxyUrl ? getProxyAgent(proxyUrl) : undefined,
      redirect: "error",
      signal: controller.signal,
    });
    if (!response.ok) return undefined;

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.startsWith("image/")) return undefined;

    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length === 0 || bytes.length > MAX_AVATAR_BYTES) return undefined;
    return { bytes, contentType };
  } catch {
    return undefined;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", onAbort);
  }
}

async function fetchImage(
  url: string,
  signal?: AbortSignal,
): Promise<ImagePayload | undefined> {
  const direct = await fetchOnce(url, undefined, signal);
  if (direct || signal?.aborted) return direct;

  const proxyUrl = detectProxyUrl();
  if (!proxyUrl) return undefined;
  return fetchOnce(url, proxyUrl, signal);
}

async function loadOne(
  url: string,
  signal?: AbortSignal,
  size = AVATAR_SIZE,
): Promise<string | undefined> {
  if (!isAllowedAvatarUrl(url)) return undefined;
  const resized = resizedAvatarUrl(url, size);
  if (resized) {
    const result = await fetchImage(resized, signal);
    if (result) {
      return toCircularDataUri(result.bytes, result.contentType, size);
    }
  }

  const result = await fetchImage(url, signal);
  return result
    ? toCircularDataUri(result.bytes, result.contentType, size)
    : undefined;
}

export function getCachedAvatar(
  url: string | null | undefined,
  size = AVATAR_SIZE,
): string | undefined {
  if (!url || !isAllowedAvatarUrl(url)) return undefined;

  const key = memoryKey(url, size);
  const cachedInMemory = getMemoryAvatar(key);
  if (cachedInMemory) return cachedInMemory;

  try {
    const cached = cache.get(cacheKey(url, size));
    if (!cached) return undefined;
    setMemoryAvatar(key, cached);
    return cached;
  } catch {
    return undefined;
  }
}

export async function loadCircularAvatars(
  urls: Array<string | null | undefined>,
  signal?: AbortSignal,
  size = AVATAR_SIZE,
): Promise<Record<string, string>> {
  const uniqueUrls = [
    ...new Set(
      urls.filter(
        (url): url is string =>
          typeof url === "string" && isAllowedAvatarUrl(url),
      ),
    ),
  ];
  const result: Record<string, string> = {};
  const missing: string[] = [];

  for (const url of uniqueUrls) {
    const cached = getCachedAvatar(url, size);
    if (cached) result[url] = cached;
    else missing.push(url);
  }

  let cursor = 0;
  const worker = async () => {
    while (cursor < missing.length) {
      if (signal?.aborted) return;
      const url = missing[cursor++];
      const loaded = await loadOne(url, signal, size);
      if (!loaded) continue;

      const key = memoryKey(url, size);
      setMemoryAvatar(key, loaded);
      try {
        cache.set(cacheKey(url, size), loaded);
      } catch {
        // Ignore cache write failures; the image can still be displayed.
      }
      result[url] = loaded;
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, missing.length) }, () =>
      worker(),
    ),
  );
  return result;
}
