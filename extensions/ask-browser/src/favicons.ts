import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const cache = join(homedir(), "Library/Application Support/AskBrowser/ui-cache/favicons");

export async function readFavicons(): Promise<Map<string, string>> {
  const icons = new Map<string, string>();
  try {
    const sites = JSON.parse(await readFile(join(cache, "sites.json"), "utf8"));
    for (const [host, path] of Object.entries(sites)) {
      if (typeof path === "string" && dirname(path) === cache && path.endsWith(".png")) {
        icons.set(host, pathToFileURL(path).href);
      }
    }
  } catch {
    // Ask may not have populated its favicon cache yet.
  }
  return icons;
}

export function siteInfo(url: string, icons: Map<string, string>) {
  const host = URL.canParse(url) ? new URL(url).hostname : "";
  const icon = icons.get(host) ?? icons.get(host.replace(/^www\./, ""));
  return { host, icon };
}
