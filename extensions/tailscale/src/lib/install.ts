import { runAppleScript } from "@raycast/utils";
import { isExecutable } from "./cli";

export const DOWNLOAD_URL = "https://tailscale.com/download/mac";
export const APP_STORE_URL = "macappstore://apps.apple.com/app/id1475387142";

const CASK = "tailscale-app";

const BREW_PATHS = ["/opt/homebrew/bin/brew", "/usr/local/bin/brew"];

export function findHomebrew(): string | undefined {
  return BREW_PATHS.find(isExecutable);
}

export function installCommand(brew = findHomebrew() ?? "brew"): string {
  return `${brew} install --cask ${CASK}`;
}

// The Homebrew formula has no app; its daemon runs as a root service.
export function startServiceCommand(brew = findHomebrew() ?? "brew"): string {
  return `sudo ${brew} services start tailscale`;
}

/** The cask is a .pkg that asks for an administrator password, so it runs in Terminal. */
export async function installInTerminal(brew: string): Promise<void> {
  await runAppleScript(
    `tell application "Terminal"
      activate
      do script "${installCommand(brew)}"
    end tell`,
  );
}
