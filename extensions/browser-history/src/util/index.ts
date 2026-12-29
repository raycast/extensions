import fs, { readFileSync } from "fs";
import path, { resolve } from "path";
import { homedir } from "os";
import { ChatGPTAtlasLocalState, SupportedBrowsers } from "../interfaces";
import { getPreferenceValues } from "@raycast/api";
import { CHROMIUM_BROWSERS, findProfile, getUserDataDirectory } from "../chromium";
import {
  defaultProfilePathArc,
  defaultProfilePathBrave,
  defaultProfilePathChrome,
  defaultProfilePathEdge,
  defaultProfilePathFirefox,
  defaultProfilePathIridium,
  defaultProfilePathOpera,
  defaultProfilePathSafari,
  defaultProfilePathVivaldi,
  defaultProfilePathOrion,
  defaultProfilePathSidekick,
  defaultProfilePathDia,
  defaultProfilePathHelium,
  defaultProfilePathComet,
  defaultProfilePathChatGPTAtlas,
  defaultProfilePathZen,
  defaultProfilePathRoar,
} from "../constants";

export const escapeLike = (term: string) => term.replace(/'/g, "''").replace(/[\\%_]/g, "\\$&");

const isWindows = process.platform === "win32";

const WINDOWS_MOZILLA_DIRECTORIES: Partial<Record<SupportedBrowsers, string[]>> = {
  [SupportedBrowsers.Firefox]: ["AppData", "Roaming", "Mozilla", "Firefox"],
  [SupportedBrowsers.Zen]: ["AppData", "Roaming", "zen"],
};

export const isAvailableOnPlatform = (browser: SupportedBrowsers) =>
  !isWindows ||
  browser in WINDOWS_MOZILLA_DIRECTORIES ||
  CHROMIUM_BROWSERS.some(({ id, windows }) => id === browser && windows);

const userLibraryDirectoryPath = () => {
  if (!process.env.HOME) {
    throw new Error("$HOME environment variable is not set.");
  }

  return path.join(process.env.HOME, "Library");
};

const getProfileName = (userDirectoryPath: string, browser: SupportedBrowsers) => {
  let profiles;
  switch (browser) {
    case SupportedBrowsers.Firefox:
      profiles = fs.existsSync(userDirectoryPath) ? fs.readdirSync(userDirectoryPath) : [];
      return profiles.filter((profile) => profile.endsWith(".default-release"))[0];
    default:
      return "Default";
  }
};

const readIniSections = (filePath: string): Record<string, string>[] => {
  let content: string;
  try {
    content = fs.readFileSync(filePath, "utf-8");
  } catch {
    // A missing or unreadable ini file must not break the search in every browser.
    return [];
  }

  return content
    .split(/^(?=\[)/m)
    .map((section) => Object.fromEntries(Array.from(section.matchAll(/^(\w+)=(.*?)\r?$/gm), (m) => [m[1], m[2]])));
};

const getLastWriteTime = (profilePath: string) =>
  Math.max(
    ...["places.sqlite", "places.sqlite-wal"].map(
      (file) => fs.statSync(path.join(profilePath, file), { throwIfNoEntry: false })?.mtimeMs ?? 0,
    ),
  );

const listMozillaProfileFolders = (directory: string) => {
  const profilesDirectory = path.join(directory, "Profiles");
  try {
    return fs.readdirSync(profilesDirectory).map((folder) => path.join(profilesDirectory, folder));
  } catch {
    return [];
  }
};

// Zen, and Firefox profiles without the ".default-release" folder suffix, need a default profile picked from the ini files (a heuristic: they do not say which one is open).
const getMozillaProfilePath = (directory: string) => {
  const installs = readIniSections(path.join(directory, "installs.ini"));
  const profiles = readIniSections(path.join(directory, "profiles.ini"));
  const withHistory = (candidates: (string | undefined)[]) =>
    candidates
      .filter((candidate): candidate is string => Boolean(candidate))
      .map((candidate) => resolve(directory, candidate))
      .filter((candidate) => fs.existsSync(path.join(candidate, "places.sqlite")));
  const newestFirst = (candidates: string[]) => candidates.sort((a, b) => getLastWriteTime(b) - getLastWriteTime(a));

  // Install sections (in either file) hold a profile path, whereas profile sections only flag theirs with "Default=1".
  // Each install (release, Twilight...) has its own, so take the one written to most recently.
  const installProfiles = newestFirst(
    withHistory([...installs, ...profiles].map((section) => section.Default).filter((value) => value !== "1")),
  );
  const flaggedProfiles = withHistory(
    profiles.filter((section) => section.Default === "1").map((section) => section.Path),
  );

  // With no usable profile, the resulting database path does not exist and the "not installed" view is shown.
  return (
    installProfiles[0] ??
    flaggedProfiles[0] ??
    // The ini files may be unreadable or outdated: fall back to the profile folders themselves.
    newestFirst(withHistory(listMozillaProfileFolders(directory)))[0] ??
    directory
  );
};

const getWindowsHistoryDbPath = (browser: SupportedBrowsers) => {
  const customProfilePath = getPreferenceValues<Preferences.SearchHistory>()[`profilePath${browser}`];
  const mozillaDirectory = WINDOWS_MOZILLA_DIRECTORIES[browser];
  if (mozillaDirectory) {
    const profilePath = customProfilePath || getMozillaProfilePath(path.join(homedir(), ...mozillaDirectory));
    return path.join(profilePath, "places.sqlite");
  }

  const chromium = CHROMIUM_BROWSERS.find(({ id }) => id === browser);
  const userDataDirectory = chromium && getUserDataDirectory(chromium);
  if (!userDataDirectory) {
    throw new Error("Unsupported browser.");
  }
  return path.join(customProfilePath || findProfile(userDataDirectory) || userDataDirectory, "History");
};

export const getHistoryDbPath = (browser: SupportedBrowsers) => {
  if (isWindows) return getWindowsHistoryDbPath(browser);

  const {
    profilePathChrome,
    profilePathFirefox,
    profilePathSafari,
    profilePathEdge,
    profilePathBrave,
    profilePathVivaldi,
    profilePathArc,
    profilePathOpera,
    profilePathIridium,
    profilePathOrion,
    profilePathSidekick,
    profilePathDia,
    profilePathHelium,
    profilePathComet,
    profilePathChatGPTAtlas,
    profilePathZen,
    profilePathRoar,
  } = getPreferenceValues<Preferences.SearchHistory>();
  const userDataDirectory = userLibraryDirectoryPath();
  let profilePath, profileName;

  switch (browser) {
    case SupportedBrowsers.Chrome:
      return profilePathChrome
        ? path.join(profilePathChrome, "History")
        : path.join(userDataDirectory, ...defaultProfilePathChrome);
    case SupportedBrowsers.Firefox:
      if (profilePathFirefox) {
        profilePath = profilePathFirefox;
      } else {
        profilePath = path.join(userDataDirectory, ...defaultProfilePathFirefox);
        profileName = getProfileName(profilePath, browser);
        // Older, refreshed, Beta, Nightly, ESR, Developer Edition and newly created profiles have no folder ending in
        // ".default-release", so fall back to the ini files.
        profilePath = profileName
          ? path.join(profilePath, profileName)
          : getMozillaProfilePath(path.dirname(profilePath));
      }
      return path.join(profilePath, "places.sqlite");
    case SupportedBrowsers.Safari:
      return profilePathSafari
        ? path.join(profilePathSafari, "History.db")
        : path.join(userDataDirectory, ...defaultProfilePathSafari);
    case SupportedBrowsers.Edge:
      return profilePathEdge
        ? path.join(profilePathEdge, "History")
        : path.join(userDataDirectory, ...defaultProfilePathEdge);
    case SupportedBrowsers.Brave:
      return profilePathBrave
        ? path.join(profilePathBrave, "History")
        : path.join(userDataDirectory, ...defaultProfilePathBrave);
    case SupportedBrowsers.Vivaldi:
      return profilePathVivaldi
        ? path.join(profilePathVivaldi, "History")
        : path.join(userDataDirectory, ...defaultProfilePathVivaldi);
    case SupportedBrowsers.Arc:
      return profilePathArc
        ? path.join(profilePathArc, "History")
        : path.join(userDataDirectory, ...defaultProfilePathArc);
    case SupportedBrowsers.Opera:
      return profilePathOpera
        ? path.join(profilePathOpera, "History")
        : path.join(userDataDirectory, ...defaultProfilePathOpera);
    case SupportedBrowsers.Iridium:
      return profilePathIridium
        ? path.join(profilePathIridium, "History")
        : path.join(userDataDirectory, ...defaultProfilePathIridium);
    case SupportedBrowsers.Orion:
      return profilePathOrion
        ? path.join(profilePathOrion, "history")
        : path.join(userDataDirectory, ...defaultProfilePathOrion);
    case SupportedBrowsers.Sidekick:
      return profilePathSidekick
        ? path.join(profilePathSidekick, "History")
        : path.join(userDataDirectory, ...defaultProfilePathSidekick);
    case SupportedBrowsers.Dia:
      return profilePathDia
        ? path.join(profilePathDia, "History")
        : path.join(userDataDirectory, ...defaultProfilePathDia);
    case SupportedBrowsers.Helium:
      return profilePathHelium
        ? path.join(profilePathHelium, "History")
        : path.join(userDataDirectory, ...defaultProfilePathHelium);
    case SupportedBrowsers.Comet:
      return profilePathComet
        ? path.join(profilePathComet, "History")
        : path.join(userDataDirectory, ...defaultProfilePathComet);
    case SupportedBrowsers.ChatGPTAtlas: {
      const localStatePath = resolve(
        homedir(),
        "Library/Application Support/com.openai.atlas/browser-data/host/Local State",
      );

      let lastUsedProfile = "Default";
      try {
        const fileContent = readFileSync(localStatePath, "utf-8");
        const localState: ChatGPTAtlasLocalState = JSON.parse(fileContent);

        // Get the last used profile
        lastUsedProfile = localState.profile.last_used;
      } catch (error) {
        console.error("Error reading local state file:", error);
      }

      return profilePathChatGPTAtlas
        ? path.join(profilePathChatGPTAtlas, "History")
        : path.join(userDataDirectory, ...defaultProfilePathChatGPTAtlas).replace("Default", lastUsedProfile);
    }
    case SupportedBrowsers.Zen:
      return path.join(
        profilePathZen || getMozillaProfilePath(path.join(userDataDirectory, ...defaultProfilePathZen)),
        "places.sqlite",
      );
    case SupportedBrowsers.Roar:
      return profilePathRoar
        ? path.join(profilePathRoar, "History")
        : path.join(userDataDirectory, ...defaultProfilePathRoar);
    default:
      throw new Error("Unsupported browser.");
  }
};

export const getHistoryTable = (browser: SupportedBrowsers): string => {
  switch (browser) {
    case SupportedBrowsers.Firefox:
    case SupportedBrowsers.Zen:
      return "moz_places";
    case SupportedBrowsers.Safari:
    case SupportedBrowsers.Orion:
      return "history_items";
    default:
      return "urls";
  }
};

export const getHistoryDateColumn = (browser: SupportedBrowsers): string => {
  switch (browser) {
    case SupportedBrowsers.Firefox:
    case SupportedBrowsers.Zen:
      return "last_visit_date";
    case SupportedBrowsers.Safari:
      return "visit_time";
    case SupportedBrowsers.Orion:
      return "LAST_VISIT_TIME";
    default:
      return "last_visit_time";
  }
};
