import { createWriteStream } from "node:fs";
import { mkdir, mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { Kind } from "./jar";

export type Link =
  | { type: "page"; url: string; name: string; kind: Kind; version?: string }
  | { type: "file"; url: string; name: string };

const PAGES: Record<string, Kind> = {
  mod: "mod",
  plugin: "mod",
  resourcepack: "resourcepack",
  shader: "shader",
  datapack: "datapack",
  modpack: "modpack",
  "mc-mods": "mod",
  "texture-packs": "resourcepack",
  shaders: "shader",
  "data-packs": "datapack",
  modpacks: "modpack",
};
const CONTENT = /\.(jar|zip|mrpack)$/i;
function decode(text: string) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

export function parseLink(text = ""): Link | undefined {
  if (!URL.canParse(text.trim())) return undefined;
  const { protocol, hostname, pathname, href: url } = new URL(text.trim());
  if (protocol !== "https:") return undefined;
  const host = hostname.replace(/^www\./, "");
  const page =
    (host === "modrinth.com" &&
      pathname.match(/^\/(mod|plugin|resourcepack|shader|datapack|modpack)\/([^/]+)(?:\/version\/([^/]+))?/)) ||
    (host === "curseforge.com" &&
      pathname.match(/^\/minecraft\/(mc-mods|texture-packs|shaders|data-packs|modpacks)\/([^/]+)/));
  if (page) {
    const [, section, name, version] = page;
    return { type: "page", url, name, kind: PAGES[section], version: version && decode(version) };
  }
  if (/(^|\.)github(usercontent)?\.com$/.test(host)) return undefined;
  if (CONTENT.test(pathname)) return { type: "file", url, name: basename(decode(pathname)) };
  return undefined;
}

export const looksLikeLink = (text: string) => /:\/\/|^\s*www\.|[a-z\d-]\.[a-z]{2,}(:\d+)?[/?#]|:\d+[/?#]/i.test(text);

const safe = (name: string) => basename(name).replace(/[\\/:*?"<>|]/g, "-");

async function save(response: Response, path: string) {
  if (!response.ok || !response.body) throw new Error(`The site answered with ${response.status}`);
  if (response.url.startsWith("http:")) throw new Error("The link leads to a site that is not secure");
  if (/^text\/html/i.test(response.headers.get("content-type") ?? "")) throw new Error("The link is not a file");
  await pipeline(Readable.fromWeb(response.body), createWriteStream(path));
  return path;
}

const DAY = 24 * 60 * 60_000;

async function downloadFolder() {
  const all = join(tmpdir(), "oneclient-downloads");
  await mkdir(all, { recursive: true });
  for (const name of await readdir(all)) {
    const old = await stat(join(all, name)).catch(() => undefined);
    if (old && Date.now() - old.mtimeMs > DAY) await rm(join(all, name), { recursive: true, force: true });
  }
  return mkdtemp(join(all, "file-"));
}

export async function download({ url, name }: { url: string; name: string }) {
  const response = await fetch(url, { signal: AbortSignal.timeout(5 * 60_000) });
  const folder = await downloadFolder();
  try {
    return await save(response, join(folder, safe(name)));
  } catch (error) {
    await rm(folder, { recursive: true, force: true });
    throw error;
  }
}
