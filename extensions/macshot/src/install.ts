import { confirmAlert, Icon, open, showToast, Toast } from "@raycast/api";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const releasesUrl = "https://github.com/sw33tLie/macshot/releases/latest";
// Raycast doesn't inherit the shell's PATH, so look where Homebrew installs itself.
const homebrewPaths = ["/opt/homebrew/bin/brew", "/usr/local/bin/brew"];
const installTimeoutMilliseconds = 10 * 60 * 1000;

/** Offers to install macshot with Homebrew when it's available, or to open the download page. */
export async function offerToInstallMacShot(isInstalled: () => Promise<boolean>) {
  const brew = homebrewPaths.find((path) => existsSync(path));
  const isConfirmed = await confirmAlert({
    title: "macshot is not installed",
    message: brew
      ? "This command needs the macshot app. Install it with Homebrew, then try again."
      : "This command needs the macshot app. Download it from its GitHub releases page, then try again.",
    icon: Icon.Download,
    primaryAction: { title: brew ? "Install with Homebrew" : "Download macshot" },
  });

  if (!isConfirmed) {
    return;
  }
  if (brew) {
    await installWithHomebrew(brew, isInstalled);
  } else {
    await open(releasesUrl);
  }
}

async function installWithHomebrew(brew: string, isInstalled: () => Promise<boolean>) {
  const progress = await showToast({
    style: Toast.Style.Animated,
    title: "Installing macshot",
    message: "This can take a few minutes",
  });

  try {
    await execFileAsync(brew, ["install", "--cask", "macshot"], {
      // Homebrew asks for confirmation by default, which nobody could answer here.
      env: { ...process.env, PATH: `${dirname(brew)}:/usr/bin:/bin:/usr/sbin:/sbin`, HOMEBREW_NO_ASK: "1" },
      timeout: installTimeoutMilliseconds,
      maxBuffer: 10 * 1024 * 1024,
    });
    // Homebrew also succeeds when it has a record of macshot but the app was deleted by hand.
    if (!(await waitUntil(isInstalled))) {
      throw new Error("The app is still missing");
    }
    // A new toast, because the command can end before changes to the first one are applied.
    await showToast({ style: Toast.Style.Success, title: "Installed macshot", message: "Run the command again" });
  } catch (error) {
    await progress.hide();
    // A dialog, because a toast disappears before its button can be used once the command ends.
    const shouldDownload = await confirmAlert({
      title: "Could not install macshot",
      message: getHomebrewError(error),
      icon: Icon.Warning,
      primaryAction: { title: "Open Download Page" },
    });
    if (shouldDownload) {
      await open(releasesUrl);
    }
  }
}

/** A newly installed app can take a moment to show up. */
async function waitUntil(condition: () => Promise<boolean>): Promise<boolean> {
  for (let attempt = 0; attempt < 10; attempt++) {
    if (await condition()) {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

function getHomebrewError(error: unknown): string {
  if (!(error instanceof Error && "stderr" in error)) {
    return error instanceof Error ? error.message : String(error);
  }
  const reason = String(error.stderr).match(/^Error: (.+)$/m)?.[1];
  // Homebrew reports a failed step as the whole command it ran, which is no use in a dialog.
  if (!reason || reason.startsWith("Failure while executing")) {
    return "Homebrew ran into a problem. To see what went wrong, run this in Terminal: brew install --cask macshot";
  }
  return reason;
}
