import fs from "fs";
import os from "os";
import { basename, join } from "path";

import { isBrowserEnabled, sortProfiles } from "./utils";
import { BrowserProfile } from "./types";

export const ORION_TYPE = "ORION";
const ORION_TITLE = "Orion";
const ORION_PROFILES_FOLDER = join("Applications", "Orion", "Orion Profiles");
const MAX_DEPTH = 3;

/**
 * Orion creates each profile as a user app bundle (see
 * https://help.kagi.com/orion/getting-started/application-integrations.html),
 * so a profile is launched by opening its bundle.
 */
export const findOrionProfileApps = (folder: string, depth = 0): string[] => {
  if (depth > MAX_DEPTH) {
    return [];
  }

  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(folder, { withFileTypes: true });
  } catch {
    return [];
  }

  return entries.flatMap((entry) => {
    if (!entry.isDirectory()) {
      return [];
    }
    const path = join(folder, entry.name);
    return entry.name.endsWith(".app") ? [path] : findOrionProfileApps(path, depth + 1);
  });
};

export const getOrionProfiles = (filter: string[], home = os.homedir()) => {
  const browser = { type: ORION_TYPE, title: ORION_TITLE };
  if (!isBrowserEnabled(filter, { ...browser, app: "", path: "", icon: "" })) {
    return [];
  }

  const profiles: BrowserProfile[] = findOrionProfileApps(join(home, ORION_PROFILES_FOLDER)).map((app) => {
    const name = basename(app, ".app");
    return {
      type: ORION_TYPE,
      browser: ORION_TITLE,
      app,
      path: app,
      name,
      icon: "",
      iconPath: app,
      label: name,
      uid: app,
    };
  });

  if (profiles.length === 0) {
    return [];
  }

  sortProfiles(profiles);
  return [{ name: ORION_TITLE, profiles }];
};
