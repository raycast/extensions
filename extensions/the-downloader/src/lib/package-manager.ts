import fs from "node:fs";
import { execa } from "execa";
import { getHomebrewPath, getWingetPath, isMac, isWindows } from "../utils.js";
import { HOMEBREW_FORMULAE, isWingetUpdateNotApplicable, WINGET_PACKAGES } from "./tools.js";
import { resetWingetPackagesCache } from "./binary.js";
import { PackageIssue } from "./tool-status.js";
import { wingetRow } from "./winget.js";

/** Caps for package-manager calls, so a wedged brew/winget can't hang a check or an upgrade forever. */
export const CHECK_TIMEOUT_MS = 90_000;
export const UPGRADE_TIMEOUT_MS = 20 * 60_000;

export function managerSetup(windows = isWindows, arch = process.arch) {
  if (windows) {
    return {
      name: "WinGet",
      action: "Get App Installer",
      url: "https://apps.microsoft.com/detail/9nblggh4nns1",
      guide: "https://learn.microsoft.com/windows/package-manager/winget/",
      instructions: "Open the Microsoft Store and install or update **App Installer**, which includes WinGet.",
    };
  }
  const pkg = arch === "arm64";
  return {
    name: "Homebrew",
    action: pkg ? "Download Homebrew Installer" : "Open Homebrew Installation Guide",
    url: pkg ? "https://github.com/Homebrew/brew/releases/latest/download/Homebrew.pkg" : "https://brew.sh/",
    guide: "https://docs.brew.sh/Installation",
    instructions: pkg
      ? "Download **Homebrew.pkg** from Homebrew’s official GitHub release. Open the downloaded package and follow the macOS installer."
      : "Open the Homebrew website and follow the installation instructions for your Mac.",
  };
}

export async function packageManagerPath(): Promise<string | null> {
  try {
    if (isWindows) return await getWingetPath();
    const brew = getHomebrewPath();
    if (!fs.statSync(brew, { throwIfNoEntry: false })?.isFile()) return null;
    fs.accessSync(brew, fs.constants.X_OK);
    return brew;
  } catch {
    return null;
  }
}

export function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : "An unknown error occurred";
}

/**
 * Upgrade the packages the version check found outdated. `outdated` is the
 * check's package → newer-version map; anything without an entry is skipped —
 * upgrading unconditionally made brew/winget error on packages that were never
 * installed through them. Returns the per-package failures plus how many
 * upgrades were attempted, so the caller can tell "all failed" from "some".
 */
export async function upgrade(
  outdated: Record<string, string>,
): Promise<{ issues: PackageIssue[]; attempted: number }> {
  const issues: PackageIssue[] = [];
  let attempted = 0;
  if (isMac) {
    const brew = getHomebrewPath();
    for (const formula of HOMEBREW_FORMULAE) {
      if (!outdated[formula]) continue;
      attempted += 1;
      try {
        await execa(brew, ["upgrade", formula], { timeout: UPGRADE_TIMEOUT_MS });
      } catch (error) {
        issues.push({ pkg: formula, message: errorMessageOf(error) });
      }
    }
  } else if (isWindows) {
    // Look winget up only when there's something for it to upgrade, and turn a
    // missing winget into per-package issues instead of throwing.
    const pending = WINGET_PACKAGES.filter((pkg) => outdated[pkg]);
    let wingetPath = "";
    if (pending.length > 0) {
      try {
        wingetPath = await getWingetPath();
      } catch (error) {
        attempted += pending.length;
        for (const pkg of pending) issues.push({ pkg, message: errorMessageOf(error) });
      }
    }
    if (wingetPath) {
      for (const pkg of pending) {
        attempted += 1;
        try {
          await execa(
            wingetPath,
            [
              "upgrade",
              "--id",
              pkg,
              "--exact",
              "--accept-source-agreements",
              "--accept-package-agreements",
              "--disable-interactivity",
            ],
            { timeout: UPGRADE_TIMEOUT_MS, stdin: "ignore" },
          );
        } catch (error) {
          // winget exits non-zero when a package has no available upgrade (it
          // may have been upgraded since the check) — not a real failure.
          const exitCode = (error as { exitCode?: number }).exitCode;
          if (exitCode === 0 || isWingetUpdateNotApplicable(exitCode)) continue;
          issues.push({ pkg, message: errorMessageOf(error) });
        }
      }
      resetWingetPackagesCache();
    }
  }
  return { issues, attempted };
}

/**
 * Every package with a newer version available, as package → newest version:
 * Homebrew formulae (or winget IDs). The Updater lists these; the download
 * prompt checks them before a download.
 */
export async function checkOutdated(): Promise<{ outdated: Record<string, string>; issues: PackageIssue[] }> {
  const outdated: Record<string, string> = {};
  const issues: PackageIssue[] = [];
  if (isMac) {
    try {
      // No explicit formula names: `brew outdated <name>` errors out for a
      // formula that isn't installed (e.g. monolith on a user who never saved
      // a webpage), failing the whole batch. List everything outdated on the
      // system instead and filter to our formulae. `current_version` is the
      // newest version available for the (installed, outdated) formula.
      const { stdout: outdatedOutput } = await execa(getHomebrewPath(), ["outdated", "--json=v2"], {
        timeout: CHECK_TIMEOUT_MS,
      });
      const info = JSON.parse(outdatedOutput) as { formulae: { name: string; current_version: string }[] };
      for (const { name, current_version } of info.formulae) {
        if (HOMEBREW_FORMULAE.includes(name)) outdated[name] = current_version;
      }
    } catch (error) {
      issues.push({ pkg: "brew", message: errorMessageOf(error) });
    }
  } else if (isWindows) {
    try {
      const wingetPath = await getWingetPath();
      const { stdout: upgradeOutput } = await execa(
        wingetPath,
        ["upgrade", "--accept-source-agreements", "--disable-interactivity"],
        {
          timeout: CHECK_TIMEOUT_MS,
          // No terminal to answer a first-run prompt in: fail instead of waiting out the timeout.
          stdin: "ignore",
        },
      );
      for (const pkg of WINGET_PACKAGES) {
        const available = wingetRow(upgradeOutput, pkg)?.available;
        if (available) outdated[pkg] = available;
      }
    } catch (error) {
      issues.push({ pkg: "winget", message: errorMessageOf(error) });
    }
  }
  return { outdated, issues };
}
