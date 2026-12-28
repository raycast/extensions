// The websites to watch, in LocalStorage, and their last checks, in a file both the Dashboard and the background check write.
import { LocalStorage } from "@raycast/api";
import { run } from "../core/proc";
import { CURL_FORMAT, type WebsiteCheck, parseCurl, websiteUrl } from "../core/websites";
import type { WebsiteState } from "../alerts/website-watch";
import { readJson, writeJson } from "./files";

const KEY = "websites";
const FILE = "websites.json";

export async function savedWebsites(): Promise<string[]> {
  try {
    const list = JSON.parse((await LocalStorage.getItem<string>(KEY)) ?? "[]");
    return Array.isArray(list)
      ? list.flatMap((u) => (typeof u === "string" && websiteUrl(u) ? [websiteUrl(u)!] : []))
      : [];
  } catch {
    return [];
  }
}

export async function saveWebsites(edit: (list: string[]) => string[]): Promise<string[]> {
  const list = [...new Set(edit(await savedWebsites()))];
  await LocalStorage.setItem(KEY, JSON.stringify(list));
  return list;
}

/**
 * One request with the system's curl, which Tinycast can run too, unlike Node's TLS. The address goes in as an argument,
 * never through a shell, and starts with its scheme.
 */
export async function checkWebsite(url: string): Promise<WebsiteCheck> {
  const r = await run(
    "/usr/bin/curl",
    ["-sS", "-o", "/dev/null", "-L", "--max-redirs", "3", "--max-time", "10", "-w", CURL_FORMAT, url],
    12_000,
  );
  return parseCurl(url, r.stdout, r.code, Date.now());
}

export type WebsiteResults = Record<string, WebsiteState>;
export const lastChecks = (): WebsiteResults => readJson<WebsiteResults>(FILE) ?? {};
export const writeChecks = (results: WebsiteResults) => writeJson(FILE, results);
