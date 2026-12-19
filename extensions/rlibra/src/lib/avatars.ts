import { Cache } from "@raycast/api";
import { fetch as undiciFetch } from "undici";

import { detectProxyUrl, getProxyAgent } from "./proxy";

const AVATAR_SIZE = 20;
const FETCH_SIZE = 40;
const REQUEST_TIMEOUT_MS = 5_000;
const MAX_AVATAR_BYTES = 512 * 1024;
const CONCURRENCY = 4;
const R2_HOST = "r2.2libra.com";

const cache = new Cache({ namespace: "rlibra-avatars" });
const memory = new Map<string, string>();

function cacheKey(url: string): string {
  return Buffer.from(url).toString("base64url");
}

function resizedAvatarUrl(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.hostname !== R2_HOST) {
      return undefined;
    }
    return `https://${R2_HOST}/cdn-cgi/image/width=${FETCH_SIZE},height=${FETCH_SIZE},fit=cover,format=png/${parsed.toString()}`;
  } catch {
    return undefined;
  }
}

function toCircularDataUri(bytes: Buffer, contentType: string): string {
  const mime = contentType.split(";")[0]?.trim() || "image/png";
  const image = `data:${mime};base64,${bytes.toString("base64")}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${AVATAR_SIZE}" height="${AVATAR_SIZE}" viewBox="0 0 ${AVATAR_SIZE} ${AVATAR_SIZE}"><defs><clipPath id="avatar-circle"><circle cx="${AVATAR_SIZE / 2}" cy="${AVATAR_SIZE / 2}" r="${AVATAR_SIZE / 2}"/></clipPath></defs><image href="${image}" xlink:href="${image}" x="0" y="0" width="${AVATAR_SIZE}" height="${AVATAR_SIZE}" preserveAspectRatio="xMidYMid slice" clip-path="url(#avatar-circle)"/></svg>`;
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
): Promise<string | undefined> {
  const resized = resizedAvatarUrl(url);
  if (resized) {
    const result = await fetchImage(resized, signal);
    if (result) return toCircularDataUri(result.bytes, result.contentType);
  }

  const result = await fetchImage(url, signal);
  return result
    ? toCircularDataUri(result.bytes, result.contentType)
    : undefined;
}

export function getCachedAvatar(
  url: string | null | undefined,
): string | undefined {
  if (!url) return undefined;

  const cachedInMemory = memory.get(url);
  if (cachedInMemory) return cachedInMemory;

  try {
    const cached = cache.get(cacheKey(url));
    if (!cached) return undefined;
    memory.set(url, cached);
    return cached;
  } catch {
    return undefined;
  }
}

export async function loadCircularAvatars(
  urls: Array<string | null | undefined>,
  signal?: AbortSignal,
): Promise<Record<string, string>> {
  const uniqueUrls = [
    ...new Set(urls.filter((url): url is string => Boolean(url))),
  ];
  const result: Record<string, string> = {};
  const missing: string[] = [];

  for (const url of uniqueUrls) {
    const cached = getCachedAvatar(url);
    if (cached) result[url] = cached;
    else missing.push(url);
  }

  let cursor = 0;
  const worker = async () => {
    while (cursor < missing.length) {
      if (signal?.aborted) return;
      const url = missing[cursor++];
      const loaded = await loadOne(url, signal);
      if (!loaded) continue;

      memory.set(url, loaded);
      try {
        cache.set(cacheKey(url), loaded);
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
