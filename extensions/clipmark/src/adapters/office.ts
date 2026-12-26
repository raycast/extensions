import { readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, isAbsolute, join, relative, sep } from "node:path";
import type { Link } from "../link";
import { cloudStorage, driveKey, validPart } from "./onedrive";

type OfficeSettings = Pick<Preferences, "officeWebFolder" | "officeLocalFolder">;

// Keep direct file addresses and the Office browser switch. Sharing links may carry access grants.
export function officeUrl(value: string): URL | undefined {
  if (!URL.canParse(value) || /[\\\p{Cc}]/u.test(value)) return;
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.hash) return;
  if (url.search && !/^\?web=[01]$/i.test(url.search)) return;
  if (url.hostname === "1drv.ms" || /^\/:\w:\/(?!r\/)/i.test(url.pathname)) return;
  return url;
}

function components(url: URL) {
  // SharePoint can prefix direct library paths with a file type and a routing indicator.
  const path = url.pathname.replace(/^\/:\w:\/r\//i, "/");
  try {
    const parts = path.split("/").filter(Boolean).map(decodeURIComponent);
    return parts.every(validPart) ? parts : [];
  } catch {
    return [];
  }
}

function folderMapping({ officeWebFolder, officeLocalFolder }: OfficeSettings) {
  if (!officeWebFolder || !officeLocalFolder || /[?#]/.test(officeWebFolder)) return;
  const remote = officeUrl(officeWebFolder);
  if (!remote || remote.pathname.startsWith("/:")) return;
  const local = officeLocalFolder.replace(/^~(?=\/|$)/, homedir());
  const prefix = components(remote);
  if (!isAbsolute(local) || !prefix.length) return;
  return { local, remote, prefix };
}

export function officeWebLink(link: Link, settings: OfficeSettings): Link | undefined {
  if (link.kind !== "file" && link.kind !== "folder" && link.kind !== "page") return;
  if (link.webUrl) {
    const direct = officeUrl(link.webUrl);
    if (direct && components(direct).length) return { ...link, url: direct.href };
  }
  if (link.kind === "page" || !isAbsolute(link.absolutePath)) return;
  const mapping = folderMapping(settings);
  if (!mapping) return;
  const path = relative(mapping.local, link.absolutePath);
  if (!path) return link.kind === "folder" ? { ...link, url: mapping.remote.href } : undefined;
  const parts = path.split(sep);
  if (!parts.every(validPart)) return;
  const url = mapping.remote.href.replace(/\/$/, "") + "/" + parts.map(encodeURIComponent).join("/");
  return { ...link, url };
}

// The abbreviated Office URI opens for viewing and avoids literal pipe delimiters in Markdown.
export function officeAppLink(web: Link): Link | undefined {
  if (web.kind !== "file" && web.kind !== "page") return;
  const url = officeUrl(web.url);
  if (!url || /\||%7c/i.test(url.pathname)) return;
  const scheme = /\.xlsx?$/i.test(url.pathname)
    ? "ms-excel"
    : /\.docx?$/i.test(url.pathname)
      ? "ms-word"
      : /\.pptx?$/i.test(url.pathname)
        ? "ms-powerpoint"
        : undefined;
  if (!scheme) return;
  url.search = "";
  url.pathname = url.pathname.replace(/^\/:\w:\/r\//i, "/");
  return { ...web, url: `${scheme}:${url.href}` };
}

function normalized(value: string) {
  return value.normalize("NFC").toLowerCase();
}

function label(value: string) {
  return normalized(value).replace(/[\s._-]+/g, "");
}

async function folders(path: string) {
  const entries = await readdir(path, { withFileTypes: true }).catch(() => []);
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
}

async function isFile(path: string) {
  return stat(path).then(
    (entry) => entry.isFile(),
    () => false,
  );
}

async function oneDriveCandidates(url: URL, parts: string[]) {
  const host = url.hostname.match(/^([a-z0-9-]+)\.sharepoint\.(?:com|de|us|cn)$/i);
  if (!host || url.port || parts.length < 4) return [];
  const [scope, site, library, ...rest] = parts;
  const personal = /^personal$/i.test(scope) && /^Documents$/i.test(library);
  if (!personal && !/^(sites|teams)$/i.test(scope)) return [];

  // Two organizations can use the same site, library and workbook names.
  const tenant = personal ? host[1].replace(/-my$/, "") : host[1];
  const rootNames = new Set(["onedrive-" + tenant]);
  if (!personal) rootNames.add("onedrive-sharedlibraries-" + tenant);
  if (personal && host[1].endsWith("-my")) {
    // For campusde-my, a personal site ending in _campus_de also supports OneDrive-Campus.
    const domain = normalized(site).match(/_([a-z0-9-]+)_([a-z]{2,})$/);
    if (domain && domain[1] + domain[2] === tenant) rootNames.add("onedrive-" + domain[1]);
  }

  const cloud = cloudStorage();
  const paths: string[] = [];
  for (const root of await folders(cloud)) {
    if (!rootNames.has(driveKey(root))) continue;
    const directory = join(cloud, root);
    if (personal) {
      paths.push(join(directory, ...rest));
    } else {
      // Finder typically names a synced library "Site Name - Documents".
      const names = [library, library.replace(/^Shared Documents$/i, "Documents")];
      for (const folder of await folders(directory)) {
        if (names.some((name) => label(folder) === label(site + "-" + name)))
          paths.push(join(directory, folder, ...rest));
      }
    }
  }
  return paths;
}

export async function localOfficeFile(
  url: URL,
  windowPath: string | undefined,
  settings: OfficeSettings,
): Promise<string | undefined> {
  const parts = components(url);
  const filename = parts.at(-1);
  if (!filename) return;
  if (windowPath && normalized(basename(windowPath)) === normalized(filename) && (await isFile(windowPath))) {
    return windowPath;
  }

  const mapping = folderMapping(settings);
  // Two accounts in one tenant can have identical paths beneath Documents.
  if (
    mapping?.remote.origin === url.origin &&
    normalized(mapping.prefix[0]) === "personal" &&
    mapping.prefix[1] &&
    normalized(parts[0]) === "personal" &&
    parts[1] &&
    normalized(mapping.prefix[1]) !== normalized(parts[1])
  )
    return;
  if (
    mapping &&
    mapping.remote.origin === url.origin &&
    mapping.prefix.length < parts.length &&
    mapping.prefix.every((part, i) => normalized(part) === normalized(parts[i]))
  ) {
    const path = join(mapping.local, ...parts.slice(mapping.prefix.length));
    return (await isFile(path)) ? path : undefined;
  }

  const matches: string[] = [];
  for (const path of await oneDriveCandidates(url, parts)) {
    if (await isFile(path)) matches.push(path);
  }
  return matches.length === 1 ? matches[0] : undefined;
}
