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
    if (han(app.localizedName)) return;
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
        return;
      }
    }
    const label = [info?.CFBundleDisplayName, info?.CFBundleName]
      .map(clean)
      .find(han);
    if (label) app.localizedName = label;
  } catch {
    /* The app may have moved mid-scan. */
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

export async function discoverLocal(old: App[]) {
  const apps = await scan([...(await spotlight()), ...old]);
  for (let i = 0; i < apps.length; i += 8) {
    await Promise.all(apps.slice(i, i + 8).map(readMetadata));
  }
  return apps;
}
