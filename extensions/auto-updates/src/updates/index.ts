import { checkAppStore, isAppStoreApp } from "./app-store";
import { installBundle } from "./bundle-installer";
import { mapWithLimit } from "./concurrency";
import { checkElectron, readElectronConfig } from "./electron";
import { caskAppPaths, checkHomebrew, findInstalledPackages, installHomebrewUpdate } from "./homebrew";
import { APPLICATION_FOLDERS, findInstalledApps } from "./installed-apps";
import { isRunning, open } from "./running-apps";
import { checkSparkle, readSparkleConfig } from "./sparkle";
import { errorMessage, macOSVersion, run } from "./system";
import {
  AvailableUpdate,
  Blocker,
  CheckFailure,
  CheckResult,
  InstalledApp,
  InstallOutcome,
  WhenRunning,
} from "./types";

const MAX_PARALLEL_CHECKS = 16;

async function checkApp(app: InstalledApp, systemVersion: string): Promise<AvailableUpdate | undefined> {
  if (isAppStoreApp(app)) return checkAppStore(app, systemVersion);
  const sparkle = await readSparkleConfig(app);
  if (sparkle) return checkSparkle(app, sparkle, systemVersion);
  const electron = await readElectronConfig(app);
  return electron ? checkElectron(app, electron) : undefined;
}

export async function checkForUpdates(folders: string[] = APPLICATION_FOLDERS): Promise<CheckResult> {
  const failures: CheckFailure[] = [];
  const attempt = async <T>(name: string, check: Promise<T>, fallback: T): Promise<T> => {
    try {
      return await check;
    } catch (error) {
      failures.push({ name, message: errorMessage(error) });
      return fallback;
    }
  };

  const [systemVersion, installed, packages] = await Promise.all([
    macOSVersion(),
    findInstalledApps(folders),
    attempt("Homebrew", findInstalledPackages(), { casks: [], formulae: [] }),
  ]);
  failures.push(...installed.failures);
  const homebrewPaths = new Set(packages.casks.flatMap(caskAppPaths));
  const apps = installed.apps.filter((app) => !homebrewPaths.has(app.path));
  const [homebrewUpdates, appUpdates] = await Promise.all([
    attempt("Homebrew", checkHomebrew(packages), []),
    mapWithLimit(apps, MAX_PARALLEL_CHECKS, (app) => attempt(app.name, checkApp(app, systemVersion), undefined)),
  ]);

  const updates = [...homebrewUpdates, ...appUpdates.filter((update) => update !== undefined)];
  return { updates: updates.sort((left, right) => left.name.localeCompare(right.name)), failures };
}

export async function installUpdate(update: AvailableUpdate, whenRunning: WhenRunning): Promise<InstallOutcome> {
  if (update.source === "homebrew") return installHomebrewUpdate(update, whenRunning);
  if (update.source === "app-store") {
    await run("/usr/bin/open", [update.storeUrl]);
    return "opened";
  }
  if (!update.package) {
    await open(update.app.path);
    return "opened";
  }
  return installBundle(update.app, update.package, whenRunning);
}

export async function findBlocker(update: AvailableUpdate): Promise<Blocker | undefined> {
  if (update.source === "app-store") return "app-store";
  if (update.source === "app" && !update.package) return "manual";
  const appPaths = update.source === "homebrew" ? update.appPaths : [update.app.path];
  const running = await Promise.all(appPaths.map(isRunning));
  return running.includes(true) ? "running" : undefined;
}
