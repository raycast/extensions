import { homedir } from "node:os";
import { join } from "node:path";

const home = homedir();

export const QODER_HOME = process.env.QODER_CONFIG_DIR || join(home, ".qoder");
export const CLI_PROJECTS_DIR = join(QODER_HOME, "projects");
export const DESKTOP_DB = join(
  home,
  "Library",
  "Application Support",
  "com.qoder.app.stable",
  "main.sqlite",
);
export const IDE_DB = join(
  home,
  "Library",
  "Application Support",
  "Qoder",
  "SharedClientCache",
  "cache",
  "db",
  "local.db",
);

export const RIPGREP_CANDIDATES = [
  "/Applications/Raycast.app/Contents/Resources/ripgrep/rg",
  "/opt/homebrew/bin/rg",
  "/usr/local/bin/rg",
  "/usr/bin/rg",
];
