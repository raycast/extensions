import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { homedir } from "node:os";
import { join } from "node:path";
import { lstat, realpath } from "node:fs/promises";
import { App, scan, stem, visible } from "./scan";

const run = promisify(execFile);
const han = (s?: string) => !!s && /\p{Script=Han}/u.test(s);
const clean = (s: unknown) =>
  typeof s === "string" && s.length < 180 && !/[\p{Cc}\p{Cf}<>/]/u.test(s)
    ? s.trim()
    : undefined;

// Read only app bundle metadata. Neither filenames nor plist values are shell commands.
async function plist(root: string, rel: string) {
  try {
    const path = join(root, rel);
    const st = await lstat(path);
    if (
      !st.isFile() ||
      st.size > 4000000 ||
      !(await realpath(path)).startsWith(root + "/")
    )
      return;
    const { stdout } = await run(
      "/usr/bin/plutil",
      ["-convert", "json", "-o", "-", "--", path],
      { encoding: "utf8", timeout: 2500, maxBuffer: 5000000 },
    );
    return JSON.parse(stdout);
  } catch {
    return;
  }
}

export async function readMetadata(app: App) {
  try {
    const root = await realpath(app.path);
    const info = await plist(root, "Contents/Info.plist");
    const id = clean(info?.CFBundleIdentifier);
    if (id) app.bundleId = id;
    const category = clean(info?.LSApplicationCategoryType);
    if (category) app.systemCategory = category;
    if (han(app.localizedName)) return !!info;
    for (const locale of [
      "zh-Hans",
      "zh_CN",
      "zh-Hans_CN",
      "zh-Hant",
      "zh_TW",
      "zh",
    ]) {
      const labels = await plist(
        root,
        "Contents/Resources/" + locale + ".lproj/InfoPlist.strings",
      );
      const label = [labels?.CFBundleDisplayName, labels?.CFBundleName]
        .map(clean)
        .find(han);
      if (label) {
        app.localizedName = label;
        return !!info;
      }
    }
    const label = [info?.CFBundleDisplayName, info?.CFBundleName]
      .map(clean)
      .find(han);
    if (label) app.localizedName = label;
    return !!info;
  } catch {
    return false; // Retry on the next pass if the app moved mid-scan.
  }
}

async function spotlight(): Promise<App[]> {
  try {
    const { stdout } = await run(
      "/usr/bin/mdfind",
      [
        "-0",
        "-onlyin",
        homedir(),
        'kMDItemContentType == "com.apple.application-bundle"',
      ],
      { encoding: "utf8", maxBuffer: 4000000, timeout: 5000 },
    );
    return stdout
      .split("\0")
      .filter(
        (path) =>
          visible(path) &&
          path.startsWith(homedir() + "/") &&
          !path.startsWith(join(homedir(), "Library") + "/") &&
          !/\/(?:\.|node_modules\/|[^/]+\.(?:xcodeproj|xcarchive|photoslibrary)\/)/i.test(
            path.slice(homedir().length),
          ),
      )
      .map((path) => ({ path, name: stem(path) }));
  } catch {
    return [];
  }
}

// Keep discovery independent of metadata parsing. Spotlight still finds new
// bundles outside the standard roots, even when no known path has changed.
export async function discoverLocal(
  previous: App[],
  registered: App[] = [],
  incremental = false,
) {
  return scanMetadata(
    previous,
    [...(await spotlight()), ...registered],
    incremental,
  );
}

export async function scanMetadata(
  previous: App[],
  registered: App[],
  incremental: boolean,
  locations?: string[],
  read = readMetadata,
) {
  const stamps = new Map<string, string>();
  const known = previous.map(({ path, name }) => ({ path, name }));
  const apps = await scan([...known, ...registered], locations, stamps);
  const byPath = new Map(previous.map((app) => [app.path, app]));
  const changed: App[] = [];
  for (const app of apps) {
    const old = byPath.get(app.path);
    const stamp = stamps.get(app.path);
    if (
      incremental &&
      stamp &&
      old?.metadataStamp === stamp &&
      app.name === old.name &&
      (!app.bundleId || app.bundleId === old.bundleId) &&
      (!han(app.localizedName) || app.localizedName === old.localizedName)
    ) {
      app.bundleId = old.bundleId;
      app.systemCategory = old.systemCategory;
      app.localizedName = old.localizedName;
      app.metadataStamp = stamp;
    } else {
      changed.push(app);
    }
  }
  // null means the locked snapshot is still current, including retry times.
  if (
    incremental &&
    previous.length &&
    !changed.length &&
    apps.length === previous.length
  )
    return null;
  for (let i = 0; i < changed.length; i += 8) {
    await Promise.all(
      changed.slice(i, i + 8).map(async (app) => {
        app.metadataStamp = (await read(app))
          ? stamps.get(app.path)
          : undefined;
      }),
    );
  }
  return apps;
}
