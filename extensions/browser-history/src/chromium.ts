import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import type { SupportedBrowsers } from "./interfaces";

export type ChromiumBrowser = {
  /** Set for the browsers that "Search Browser History" offers too. */
  id?: `${SupportedBrowsers}`;
  /** Names the application can be installed under; the first one is shown to the user. */
  names: string[];
  /** User data directory relative to the home folder. */
  windows?: string;
  macOS?: string;
};

const LOCAL = "AppData/Local/";
const ROAMING = "AppData/Roaming/";
const SUPPORT = "Library/Application Support/";

// Paths come from github.com/moonD4rk/HackBrowserData (internal/browser/table.go) and other Store extensions.
export const CHROMIUM_BROWSERS: ChromiumBrowser[] = [
  {
    id: "Chrome",
    names: ["Google Chrome"],
    windows: LOCAL + "Google/Chrome/User Data",
    macOS: SUPPORT + "Google/Chrome",
  },
  {
    names: ["Google Chrome Beta"],
    windows: LOCAL + "Google/Chrome Beta/User Data",
    macOS: SUPPORT + "Google/Chrome Beta",
  },
  {
    names: ["Google Chrome Dev"],
    windows: LOCAL + "Google/Chrome Dev/User Data",
    macOS: SUPPORT + "Google/Chrome Dev",
  },
  {
    names: ["Google Chrome Canary"],
    windows: LOCAL + "Google/Chrome SxS/User Data",
    macOS: SUPPORT + "Google/Chrome Canary",
  },
  { names: ["Chromium"], windows: LOCAL + "Chromium/User Data", macOS: SUPPORT + "Chromium" },
  {
    id: "Edge",
    names: ["Microsoft Edge"],
    windows: LOCAL + "Microsoft/Edge/User Data",
    macOS: SUPPORT + "Microsoft Edge",
  },
  {
    id: "Brave",
    names: ["Brave", "Brave Browser"],
    windows: LOCAL + "BraveSoftware/Brave-Browser/User Data",
    macOS: SUPPORT + "BraveSoftware/Brave-Browser",
  },
  {
    names: ["Yandex Browser", "Yandex", "Яндекс", "Яндекс Браузер"],
    windows: LOCAL + "Yandex/YandexBrowser/User Data",
    macOS: SUPPORT + "Yandex/YandexBrowser",
  },
  { id: "Vivaldi", names: ["Vivaldi"], windows: LOCAL + "Vivaldi/User Data", macOS: SUPPORT + "Vivaldi" },
  {
    id: "Opera",
    names: ["Opera", "Opera Browser"],
    windows: ROAMING + "Opera Software/Opera Stable",
    macOS: SUPPORT + "com.operasoftware.Opera",
  },
  {
    names: ["Opera GX", "Opera GX Browser"],
    windows: ROAMING + "Opera Software/Opera GX Stable",
    macOS: SUPPORT + "com.operasoftware.OperaGX",
  },
  { id: "Arc", names: ["Arc"], macOS: SUPPORT + "Arc/User Data" },
  { id: "Dia", names: ["Dia"], macOS: SUPPORT + "Dia/User Data" },
  { id: "Comet", names: ["Comet"], windows: LOCAL + "Perplexity/Comet/User Data", macOS: SUPPORT + "Comet" },
  { id: "Helium", names: ["Helium"], windows: LOCAL + "imput/Helium/User Data", macOS: SUPPORT + "net.imput.helium" },
  { id: "ChatGPTAtlas", names: ["ChatGPT Atlas"], macOS: SUPPORT + "com.openai.atlas/browser-data/host" },
  { id: "Iridium", names: ["Iridium"], macOS: SUPPORT + "Iridium" },
  { id: "Sidekick", names: ["Sidekick"], macOS: SUPPORT + "Sidekick" },
  { id: "Roar", names: ["Roar"], macOS: SUPPORT + "Roar" },
  { names: ["Cốc Cốc", "CocCoc"], windows: LOCAL + "CocCoc/Browser/User Data", macOS: SUPPORT + "Coccoc" },
  { names: ["360 Speed X", "360极速浏览器X"], windows: LOCAL + "360ChromeX/Chrome/User Data" },
  { names: ["360 Speed", "360极速浏览器"], windows: LOCAL + "360chrome/Chrome/User Data" },
  { names: ["QQ Browser", "QQ浏览器"], windows: LOCAL + "Tencent/QQBrowser/User Data" },
  { names: ["Sogou Explorer", "搜狗高速浏览器"], windows: LOCAL + "Sogou/SogouExplorer/User Data" },
];

export function getUserDataDirectory(browser: ChromiumBrowser, home = homedir()): string | undefined {
  const relativePath = process.platform === "win32" ? browser.windows : browser.macOS;
  return relativePath && join(home, ...relativePath.split("/"));
}

/** Profile folders that have a history, the most recently written first. */
function listProfiles(userDataDirectory: string): { directory: string; writtenAt: number }[] {
  let folders: string[];
  try {
    folders = readdirSync(userDataDirectory);
  } catch {
    return [];
  }
  // Opera can keep its only profile in the user data directory itself.
  return [userDataDirectory, ...folders.map((folder) => join(userDataDirectory, folder))]
    .flatMap((directory) => {
      try {
        return [{ directory, writtenAt: statSync(join(directory, "History")).mtimeMs }];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.writtenAt - a.writtenAt);
}

/** Chromium opens external links in its last used profile, so history is read from that one when it is known. */
function findLastUsedProfile(userDataDirectory: string): string | undefined {
  try {
    const localState = JSON.parse(readFileSync(join(userDataDirectory, "Local State"), "utf-8"));
    const directory = join(userDataDirectory, localState.profile.last_used);
    return existsSync(join(directory, "History")) ? directory : undefined;
  } catch {
    return undefined;
  }
}

export function findProfile(userDataDirectory: string): string | undefined {
  return findLastUsedProfile(userDataDirectory) ?? listProfiles(userDataDirectory)[0]?.directory;
}

/** The installed browser with the most recently written history; a fixed order would always pick the preinstalled Edge. */
export function detectBrowser(home = homedir()): { browser: ChromiumBrowser; profile: string } | undefined {
  const [latest] = CHROMIUM_BROWSERS.flatMap((browser) => {
    const userDataDirectory = getUserDataDirectory(browser, home);
    const [newest] = userDataDirectory ? listProfiles(userDataDirectory) : [];
    return userDataDirectory && newest ? [{ browser, userDataDirectory, ...newest }] : [];
  }).sort((a, b) => b.writtenAt - a.writtenAt);
  return (
    latest && { browser: latest.browser, profile: findLastUsedProfile(latest.userDataDirectory) ?? latest.directory }
  );
}
