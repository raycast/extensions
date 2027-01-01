import { closeMainWindow, showHUD } from "@raycast/api";
import { execFile } from "child_process";
import { promisify } from "util";
import { Listing } from "./spaces";

export const WEBSITE = "https://leapdeck.app";

/** `leapdeck://space/Mail%20and%20chat` and the like. */
export function link(verb: "space" | "send", target: string | number, query = ""): string {
  return `leapdeck://${verb}/${encodeURIComponent(String(target).trim())}${query}`;
}

/**
 * Asks Leapdeck for something. It says on screen how that went, so there is nothing to add here, except when it is not
 * installed, or when `listing` already says the answer will be its Pro tab.
 */
export async function open(url: string, listing?: Listing | null) {
  // First, so the window that was in front is in front again: the one a send link moves.
  await closeMainWindow();
  try {
    // -g leaves Leapdeck behind that window as well.
    await promisify(execFile)("/usr/bin/open", ["-g", url]);
    if (listing?.pro === false) await showHUD("Raycast commands are part of Leapdeck Pro");
  } catch {
    await showHUD("Leapdeck is not installed. Get it at leapdeck.app");
  }
}
