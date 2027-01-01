import { closeMainWindow, getApplications, open } from "@raycast/api";
import { homedir } from "os";
import { join } from "path";
import { App, argumentsToOpen, askRepositories, BUNDLE_ID, hasCommand, readApp, runCommand } from "./command";
import { Repositories } from "./documents";
import { DOWNLOAD_URL, FinderGitFailure } from "./failure";
import { nowSeconds } from "./text";

/**
 * The installed FinderGit, by its bundle identifier: in the usual folders first, which costs one
 * short read, then wherever Raycast knows applications. One too old to answer is given only when
 * there is no better one.
 */
export async function findFinderGit(): Promise<App | null> {
  let old: App | null = null;
  const firstAble = async (paths: string[]) => {
    for (const path of paths) {
      const app = await readApp(path);
      if (app && hasCommand(app)) return app;
      old ??= app;
    }
    return null;
  };
  const usual = ["/Applications", join(homedir(), "Applications")].map((folder) => join(folder, "FinderGit.app"));
  const elsewhere = async () =>
    (await getApplications()).filter(({ bundleId }) => bundleId === BUNDLE_ID).map(({ path }) => path);
  return (await firstAble(usual)) ?? (await firstAble(await elsewhere())) ?? old;
}

async function installed(): Promise<App> {
  const app = await findFinderGit();
  if (!app) throw new FinderGitFailure("missing");
  return app;
}

/** The list, and when it was asked for: while FinderGit follows the repositories, it is true of that moment. */
export type Reading = Repositories & { readAt: number };

export async function readRepositories(): Promise<Reading> {
  const readAt = nowSeconds();
  return { ...(await askRepositories(await installed())), readAt };
}

/** When the list was true: now, or when FinderGit last had a window open. */
export const trueAt = ({ live, asOf, readAt }: Reading) => (live ? readAt : asOf);

/** Shows a path in FinderGit, starting it when it is closed. FinderGit only moves its view: no Git action runs. */
export async function openInFinderGit(path: string, view?: "changes") {
  await runCommand(await installed(), argumentsToOpen(path, view), "open");
  await closeMainWindow().catch(() => undefined);
}

/** Opens the app itself, on the person's own click. The caller says a failure, where it can. */
export async function openFinderGit() {
  const app = await findFinderGit();
  await open(app?.path ?? DOWNLOAD_URL);
}
