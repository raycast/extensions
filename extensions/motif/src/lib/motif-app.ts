import { Application, Cache, closeMainWindow, getApplications, open } from "@raycast/api";
import { useSyncExternalStore } from "react";
import { motif } from "./cli";
import { componentLink } from "./links";
import { withToast } from "./toast";

/**
 * Decides where things open: in Motif.app when it is installed, else in the
 * browser gallery. Only components and the front page exist in both. Views
 * offer the app's other links, such as a shortlist, only when it is installed.
 */

const BUNDLE_ID = "com.yosofbadr.motif";

const cache = new Cache({ namespace: "motif-app" });

/** Starts from the last launch's answer, so action titles do not flicker while the lookup runs. */
let installed = cache.get("installed") === "true";
let lookup: Promise<Application | undefined> | undefined;
const listeners = new Set<() => void>();

/** Motif.app, looked up once per command launch: listing every application is slow. */
function findApp(): Promise<Application | undefined> {
  lookup ??= getApplications()
    .catch(() => [])
    .then((apps) => {
      const app = apps.find(({ bundleId }) => bundleId === BUNDLE_ID);
      installed = app !== undefined;
      cache.set("installed", String(installed));
      listeners.forEach((notify) => notify());
      return app;
    });
  return lookup;
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  findApp();
  return () => void listeners.delete(notify);
}

/** Whether Motif.app is installed. Cheap enough for every tile in a grid to ask. */
export const useMotifApp = () => useSyncExternalStore(subscribe, () => installed);

/** Open a component, or motif itself without an id. */
export async function openMotif(id?: string): Promise<void> {
  await withToast("Opening Motif", "Could not open Motif", async () => {
    const app = await findApp();
    if (app) await open(id ? componentLink(id) : app.path, id ? app : undefined);
    else await open(await galleryUrl(id));
    await closeMainWindow();
  });
}

/** Open one of the app's own links. */
export async function openInApp(link: string): Promise<void> {
  await withToast("Opening Motif", "Could not open Motif", async () => {
    await openAppLink(link);
    await closeMainWindow();
  });
}

/** Open one of the app's own links without showing a toast (safe for menu bar commands). */
export async function openAppLink(link: string): Promise<void> {
  await open(link, await findApp());
}

/** Starts the gallery server when it is not running. It stops by itself after 30 idle minutes. */
async function galleryUrl(id?: string): Promise<string> {
  const args = ["gallery", ...(id ? [id] : []), "--detach", "--no-open"];
  const { page } = await motif<{ page: string }>(args, { timeout: 20_000 });
  return page;
}
