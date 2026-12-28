import type { TimelineEvent } from "./events";

/** One installation as install.log tells it, with the version its packages or file names allow. */
export interface InstallBlock {
  date: Date;
  packageIds: string[];
  version?: string;
  versionSource?: "package" | "file";
}

interface LoggedPackage {
  id: string;
  version: string;
  url: string;
}

const HEADER = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)([+-]\d\d):?(\d\d)? \S+ ((?:system_)?installd\[\d+\]): (.*)$/;
const PACKAGE = /^\s+"?PKLeopardPackage <id=([^,>]*), version=([^,>]*), url=(.*)>"?,?\s*$/;
/** Empty or nothing but zeros: the package was built without a version. */
const PLACEHOLDER = /^[0.]*$/;
const MATCH_TOLERANCE = 2000;

function fileVersions(url: string): string[] {
  const path = url.split("#")[0].replace(/\/+$/, "");
  let name = path.slice(path.lastIndexOf("/") + 1);
  try {
    name = decodeURIComponent(name);
  } catch {
    // A stray "%" leaves the name as it is.
  }
  return name
    .replace(/\.m?pkg$/i, "")
    .split(/[\s_+()[\]{}-]+/)
    .flatMap((part) => /^v?(\d+(?:\.\d+)+)$/i.exec(part)?.[1] ?? []);
}

function blockVersion(packages: LoggedPackage[]): Pick<InstallBlock, "version" | "versionSource"> {
  const versions = new Set(packages.map((item) => item.version));
  if ([...versions].every((version) => PLACEHOLDER.test(version))) {
    // Two different numbers, as in the name of a binary delta, leave open which one was installed.
    const named = new Set(packages.flatMap((item) => fileVersions(item.url)));
    const [version] = named;
    return named.size === 1 && !PLACEHOLDER.test(version) ? { version, versionSource: "file" } : {};
  }
  const [version] = versions;
  return versions.size === 1 ? { version, versionSource: "package" } : {};
}

const packageKey = (ids: string[]) => JSON.stringify([...new Set(ids)].sort());

/** Takes the lines of all log files oldest first, as one installation may span a rotation. */
export function createInstallLogParser() {
  const blocks: InstallBlock[] = [];
  const open = new Map<string, LoggedPackage[]>();
  // Lines of a package list carry no process of their own.
  let service: string | undefined;

  const addLine = (line: string) => {
    const header = HEADER.exec(line);
    if (!header) {
      const match = PACKAGE.exec(line);
      if (match && service) open.get(service)?.push({ id: match[1], version: match[2].trim(), url: match[3] });
      return;
    }
    const [, day, time, hours, minutes, process, message] = header;
    service = process;
    if (message.includes("----- Begin install -----")) open.set(process, []);
    if (!message.startsWith('Installed "')) return;
    const packages = open.get(process);
    open.delete(process);
    const date = new Date(`${day}T${time}${hours}:${minutes ?? "00"}`);
    if (!packages?.length || Number.isNaN(date.getTime())) return;
    const packageIds = [...new Set(packages.map((item) => item.id))].sort();
    blocks.push({ date, packageIds, ...blockVersion(packages) });
  };

  return { addLine, blocks };
}

export function needsVersion(event: TimelineEvent): boolean {
  return !event.version && event.packageIds.length > 0;
}

/** Fills only missing versions. IDs and keys stay, so that bookmarks still fit. */
export function addVersions(events: TimelineEvent[], blocks: InstallBlock[]): TimelineEvent[] {
  const byPackages = new Map<string, InstallBlock[]>();
  for (const block of blocks) {
    const key = packageKey(block.packageIds);
    byPackages.set(key, [...(byPackages.get(key) ?? []), block]);
  }
  return events.map((event) => {
    if (!needsVersion(event)) return event;
    const matches = (byPackages.get(packageKey(event.packageIds)) ?? []).filter(
      (block) => Math.abs(block.date.getTime() - event.date.getTime()) <= MATCH_TOLERANCE,
    );
    const version = matches[0]?.version;
    if (!version || matches.some((block) => block.version !== version)) return event;
    const versionSource = matches.every((block) => block.versionSource === "package") ? "package" : "file";
    return { ...event, version, versionSource };
  });
}
