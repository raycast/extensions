import { open } from "node:fs/promises";

export async function readCompanionFeed(
  file: "companion-integration.json" | "search-companion-integration.json",
  fetcher: typeof fetch,
): Promise<unknown> {
  const url = `https://raw.githubusercontent.com/chenghsj/app-hopper/main/assets/${file}`;
  const response = await fetcher(url, { redirect: "error", signal: AbortSignal.timeout(3000) });
  if (!response.ok) return;
  const metadata: unknown = await response.json();
  if (metadata && typeof metadata === "object" && "companion" in metadata) return metadata.companion;
}

export function httpsUrl(value: string): URL {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.hash) {
    throw new Error("Companion downloads must use HTTPS without credentials or fragments");
  }
  return url;
}

/** The caller verifies the temporary archive before installing it and owns cleanup. */
export async function downloadCompanionArchive(
  address: string,
  temp: string,
  maxBytes: number,
  fetcher: typeof fetch,
  allowedHosts?: readonly string[],
) {
  const signal = AbortSignal.timeout(30000);
  let url = httpsUrl(address);
  let response: Response | undefined;
  for (let redirects = 0; redirects <= 5; redirects++) {
    if (allowedHosts && !allowedHosts.includes(url.host)) throw new Error("Unexpected companion download host");
    response = await fetcher(url.href, { redirect: "manual", signal });
    if (![301, 302, 303, 307, 308].includes(response.status)) break;
    await response.body?.cancel();
    const location = response.headers.get("location");
    if (!location || redirects === 5) throw new Error("Invalid companion download redirect");
    url = httpsUrl(new URL(location, url).href);
  }
  if (!response?.ok) {
    await response?.body?.cancel();
    throw new Error(`Companion download failed (HTTP ${response?.status})`);
  }
  if (Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel();
    throw new Error("Companion package is too large");
  }
  if (!response.body) throw new Error("Companion download was empty");
  const output = await open(temp, "wx", 0o600);
  const reader = response.body.getReader();
  try {
    let size = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > maxBytes) throw new Error("Companion package is too large");
      await output.writeFile(chunk.value);
    }
  } finally {
    await reader.cancel().catch(() => {});
    await output.close();
  }
}
