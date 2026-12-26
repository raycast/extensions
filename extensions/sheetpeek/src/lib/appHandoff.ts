import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Application, getApplications } from "@raycast/api";

export const SHEETPEEK_APP_NAME = "SheetPeek";
export const SHEETPEEK_BREW_CMD = "brew install --cask bearcatty/tap/sheetpeek";
export const SHEETPEEK_URL = "https://sheetpeek.app";

export async function findSheetPeekApp(): Promise<Application | null> {
  const knownPaths = [
    "/Applications/SheetPeek.app",
    path.join(os.homedir(), "Applications", "SheetPeek.app"),
  ];

  for (const appPath of knownPaths) {
    if (fs.existsSync(appPath)) {
      return { name: SHEETPEEK_APP_NAME, path: appPath };
    }
  }

  try {
    const apps = await getApplications();
    const match = apps.find(
      (app) =>
        app.name.toLowerCase() === "sheetpeek" ||
        app.bundleId?.toLowerCase().includes("sheetpeek") ||
        app.path.endsWith("/SheetPeek.app"),
    );
    return match ?? null;
  } catch {
    return null;
  }
}
