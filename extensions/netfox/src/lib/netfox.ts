import { getApplications, LocalStorage, open } from "@raycast/api";
import { homedir } from "os";
import { join } from "path";
import { answersCommands, App, askApp, BUNDLE_ID, Question, readApp } from "./command";
import {
  Answer,
  Device,
  readAlerts,
  readDeviceDetail,
  readDevices,
  readExposed,
  readListeners,
  Alerts,
  DeviceDetail,
} from "./documents";
import { DOWNLOAD_URL, NetfoxFailure } from "./failure";
import { askOrForget, askOrRecall, KEPT, Outcome, Store } from "./remembered";
import { askWho, Who } from "./who";

/** Raycast keeps it encrypted: the last answers hold the names and addresses of someone's home. */
export const store: Store = {
  getItem: (key) => LocalStorage.getItem<string>(key),
  setItem: (key, value) => LocalStorage.setItem(key, value),
  removeItem: (key) => LocalStorage.removeItem(key),
};

/**
 * The installed Netfox, by its bundle identifier: in the usual folders first, which costs one
 * short read, then wherever Raycast knows applications. One too old to answer is given only when
 * there is no better one.
 */
export async function findNetfox(): Promise<App | null> {
  let old: App | null = null;
  for (const folder of ["/Applications", join(homedir(), "Applications")]) {
    const app = await readApp(join(folder, "Netfox.app"));
    if (app && answersCommands(app)) return app;
    old ??= app;
  }
  const elsewhere = (await getApplications()).filter((application) => application.bundleId === BUNDLE_ID);
  for (const { path } of elsewhere) {
    const app = await readApp(path);
    if (app && answersCommands(app)) return app;
    old ??= app;
  }
  return old;
}

/** Asks Netfox. It fails with a `NetfoxFailure`, never with an old answer. */
export const ask = <Body>(question: Question<Body>): Promise<Answer<Body>> =>
  askOrForget(async () => {
    const app = await findNetfox();
    if (!app) throw new NetfoxFailure("missing");
    return askApp(app, question);
  }, store);

/** A question a view asks, and where its last answer is kept, if it is. */
export type View<Body> = Question<Body> & { key?: string; isEmpty?: (answer: Body) => boolean };

export const DEVICES: View<{ devices: Device[] }> = {
  word: "devices",
  key: KEPT.devices,
  read: readDevices,
  isEmpty: ({ devices }) => devices.length === 0,
};
export const EXPOSED: View<ReturnType<typeof readExposed>> = {
  word: "exposed",
  key: KEPT.exposed,
  read: readExposed,
  isEmpty: ({ risks, services, notScanned }) => risks.length + services.length + notScanned.length === 0,
};
/** Not kept: a list of ports from an hour ago would answer "is it reachable?" wrongly. */
export const LISTENERS: View<ReturnType<typeof readListeners>> = { word: "listeners", read: readListeners };
export const alerts = (limit: number): Question<Alerts> => ({
  word: "alerts",
  options: ["--limit", String(limit)],
  read: readAlerts,
});
export const deviceDetail = (operand: string): View<DeviceDetail> => ({
  word: "device",
  operand,
  read: readDeviceDetail,
});

export const askForView = <Body>(view: View<Body>): Promise<Outcome<Body>> =>
  askOrRecall({ ...view, ask: () => ask(view) }, store);

/** The details of one device from a list, for its view. */
export const askForDevice = (who: Who) => askWho(who, (operand) => askForView(deviceDetail(operand)));

/** Opens the app, on the person's own click: nothing here does it by itself. The caller says a failure, where it can. */
export async function openNetfox() {
  const app = await findNetfox();
  await open(app?.path ?? DOWNLOAD_URL);
}
