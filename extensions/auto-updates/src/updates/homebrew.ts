import { existsSync } from "node:fs";
import { dirname } from "node:path";
import { APPLICATION_FOLDERS, readInstalledApp } from "./installed-apps";
import { whileQuit } from "./running-apps";
import { errorMessage, run, runToCompletion } from "./system";
import { HomebrewUpdate, InstallOutcome, ReleaseNotes, WhenRunning } from "./types";

type OutdatedPackage = { name: string; installed_versions: string[]; current_version: string; pinned: boolean };
type Outdated = { formulae: OutdatedPackage[]; casks: OutdatedPackage[] };

type CaskArtifact = { app?: unknown; target?: string };
export type InstalledCask = {
  token: string;
  name: string[];
  homepage: string;
  url: string;
  artifacts: CaskArtifact[];
};
export type InstalledFormula = {
  name: string;
  full_name: string;
  homepage: string;
  urls: { stable?: { url: string } };
};
export type InstalledPackages = { casks: InstalledCask[]; formulae: InstalledFormula[] };

const BREW = ["/opt/homebrew/bin/brew", "/usr/local/bin/brew"].find((path) => existsSync(path));

function brewEnvironment(executable: string): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PATH: `${dirname(executable)}:/usr/bin:/bin:/usr/sbin:/sbin`,
    HOMEBREW_NO_ENV_HINTS: "1",
    NONINTERACTIVE: "1",
  };
}

export function caskAppPaths(cask: InstalledCask): string[] {
  return cask.artifacts.flatMap((artifact) => (artifact.app && artifact.target ? [artifact.target] : []));
}

function displayVersion(version: string): string {
  return version.split(",")[0] ?? version;
}

function gitHubReleases(...urls: (string | undefined)[]): ReleaseNotes | undefined {
  const repository = urls.map((url) => /^https:\/\/github\.com\/[^/]+\/[^/]+/.exec(url ?? "")?.[0]).find(Boolean);
  return repository ? { format: "url", value: `${repository.replace(/\.git$/, "")}/releases` } : undefined;
}

function toUpdate(
  item: OutdatedPackage,
  details: Pick<HomebrewUpdate, "kind" | "name" | "homepage" | "appPaths" | "releaseNotes">,
): HomebrewUpdate {
  return {
    source: "homebrew",
    id: `homebrew:${details.kind}:${item.name}`,
    token: item.name,
    installedVersion: displayVersion(item.installed_versions.at(-1) ?? ""),
    newVersion: displayVersion(item.current_version),
    ...details,
  };
}

export function toHomebrewUpdates(outdated: Outdated, installed: InstalledPackages): HomebrewUpdate[] {
  const casks = outdated.casks.map((item) => {
    const cask = installed.casks.find((candidate) => candidate.token === item.name);
    return toUpdate(item, {
      kind: "cask",
      name: cask?.name[0] ?? item.name,
      homepage: cask?.homepage ?? `https://formulae.brew.sh/cask/${item.name}`,
      appPaths: cask ? caskAppPaths(cask) : [],
      releaseNotes: gitHubReleases(cask?.url, cask?.homepage),
    });
  });
  const formulae = outdated.formulae.map((item) => {
    const formula = installed.formulae.find((candidate) => candidate.full_name === item.name);
    return toUpdate(item, {
      kind: "formula",
      name: formula?.name ?? item.name,
      homepage: formula?.homepage ?? `https://formulae.brew.sh/formula/${item.name}`,
      appPaths: [],
      releaseNotes: gitHubReleases(formula?.urls.stable?.url, formula?.homepage),
    });
  });
  return [...casks, ...formulae];
}

function withoutPinned({ casks, formulae }: Outdated): Outdated {
  return { casks: casks.filter((item) => !item.pinned), formulae: formulae.filter((item) => !item.pinned) };
}

export async function findInstalledPackages(): Promise<InstalledPackages> {
  if (!BREW) return { casks: [], formulae: [] };
  return JSON.parse(await run(BREW, ["info", "--json=v2", "--installed"], brewEnvironment(BREW))) as InstalledPackages;
}

export async function checkHomebrew(installed: InstalledPackages): Promise<HomebrewUpdate[]> {
  if (!BREW) return [];
  const output = await run(BREW, ["outdated", "--json=v2", "--greedy"], brewEnvironment(BREW));
  return toHomebrewUpdates(withoutPinned(JSON.parse(output) as Outdated), installed);
}

export function upgradeArguments({ kind, token, appPaths }: HomebrewUpdate): string[] {
  const folder = APPLICATION_FOLDERS.find((candidate) => appPaths.some((appPath) => dirname(appPath) === candidate));
  return ["upgrade", "--yes", `--${kind}`, ...(folder ? [`--appdir=${folder}`] : []), token];
}

async function upgrade(executable: string, update: HomebrewUpdate): Promise<void> {
  try {
    await runToCompletion(executable, upgradeArguments(update), brewEnvironment(executable));
  } catch (error) {
    if (!errorMessage(error).includes("sudo:")) throw error;
    throw new Error(`Needs your password. Run "brew upgrade ${update.token}" in Terminal.`, { cause: error });
  }
}

export async function installHomebrewUpdate(update: HomebrewUpdate, whenRunning: WhenRunning): Promise<InstallOutcome> {
  if (!BREW) throw new Error("Homebrew is not installed");
  const executable = BREW;
  const apps = (await Promise.all(update.appPaths.map(readInstalledApp))).filter((app) => app !== undefined);
  if (apps.length > 0) {
    await runToCompletion(executable, ["fetch", `--${update.kind}`, update.token], brewEnvironment(executable));
  }
  return whileQuit(apps, whenRunning, () => upgrade(executable, update));
}
