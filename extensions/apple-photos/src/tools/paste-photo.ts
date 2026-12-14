import { type Application, Clipboard, LocalStorage, type Tool, getFrontmostApplication } from "@raycast/api";
import { basename } from "path";

import { exportForClipboard } from "../api/export";
import { itemInfo, itemNoun } from "../ai/confirm";
import { fields } from "../ai/input";
import { type ToolItem, itemById, toolItem } from "../ai/items";
import { explained } from "../failure";

type Input = {
  /** The item's id, as search-photos returns it. */
  id: string;
};

const RAYCAST = "com.raycast.macos";

/** Where a confirmation leaves the app it named, one key per item, for the paste it was asked for. */
const CONFIRMED_APP = "paste-photo-app:";

/** A confirmation older than this is one left unanswered: the next one asked drops it. */
const LEFTOVER_AFTER_MS = 24 * 60 * 60 * 1000;

type App = Pick<Application, "name" | "bundleId" | "path">;
type Confirmed = App & { at: number };

/** What a confirmation left, or undefined when it can't be read. */
function readConfirmed(stored: string): Confirmed | undefined {
  try {
    const confirmed = JSON.parse(stored) as Confirmed;
    return typeof confirmed?.at === "number" ? confirmed : undefined;
  } catch {
    return undefined;
  }
}

const leftover = (stored: string) => Date.now() - (readConfirmed(stored)?.at ?? 0) >= LEFTOVER_AFTER_MS;

/** Leaves the app a confirmation named for the item, and drops those left unanswered. */
async function confirmApp(uuid: string, app: App) {
  const stored = await LocalStorage.allItems<Record<string, string>>();
  const stale = Object.keys(stored).filter((key) => key.startsWith(CONFIRMED_APP) && leftover(stored[key]));
  await Promise.all(stale.map((key) => LocalStorage.removeItem(key)));
  const confirmed: Confirmed = { name: app.name, bundleId: app.bundleId, path: app.path, at: Date.now() };
  await LocalStorage.setItem(`${CONFIRMED_APP}${uuid}`, JSON.stringify(confirmed));
}

/**
 * The app the latest confirmation for this item named, however long ago it was answered; read once.
 * Undefined when none was asked for it (the user lets Paste Photo run without asking); null when
 * what it left can't be read.
 */
async function confirmedApp(uuid: string): Promise<App | null | undefined> {
  const key = `${CONFIRMED_APP}${uuid}`;
  const stored = await LocalStorage.getItem<string>(key);
  if (stored === undefined) return undefined;
  await LocalStorage.removeItem(key);
  const confirmed = readConfirmed(stored);
  return confirmed ? { name: confirmed.name, bundleId: confirmed.bundleId, path: confirmed.path } : null;
}

/** The app the item is pasted into: the one in front of Raycast. */
async function frontmostApp(): Promise<Application> {
  const app = await getFrontmostApplication();
  if (app.bundleId === RAYCAST) {
    throw new Error(
      "Raycast is the frontmost app, so there is no other app to paste into: use copy-photo, and the user pastes it.",
    );
  }
  return app;
}

/** Names the app the item goes into. */
export const confirmation: Tool.Confirmation<Input> = (input) =>
  explained(async () => {
    const [asset, app] = await Promise.all([itemById(fields(input).id), frontmostApp()]);
    const { info, image } = await itemInfo(asset);
    await confirmApp(asset.uuid, app);
    return {
      message: `Paste this ${itemNoun(asset)} into ${app.name}?`,
      info: [{ name: "App", value: app.name }, ...info],
      image,
    };
  });

type Pasted = { pasted: ToolItem; into: string; file: string };
type Copied = { copied: ToolItem; file: string; message: string };

/**
 * Pastes one item into the frontmost app as Paste does: exported from Photos with its edits, through
 * the clipboard, which then holds it. The app is the one the confirmation named. An export can take a
 * while (a long video): when that app is no longer in front by then, the item is only copied, never
 * pasted elsewhere. With no confirmation asked for it, the app is the one in front of Raycast.
 */
export default function tool(input: Input): Promise<Pasted | Copied> {
  return explained(async () => {
    const [asset, front] = await Promise.all([itemById(fields(input).id), frontmostApp()]);
    const confirmed = await confirmedApp(asset.uuid);
    const app = confirmed === undefined ? front : confirmed;
    const file = await exportForClipboard(asset);
    const now = await getFrontmostApplication();
    if (!app || now.bundleId !== app.bundleId || now.path !== app.path) {
      await Clipboard.copy({ file });
      const why = app
        ? `${app.name} was no longer in front when the ${itemNoun(asset)} was ready`
        : "the app its confirmation named couldn't be read";
      return {
        copied: toolItem(asset),
        file: basename(file),
        message: `Copied to the clipboard, not pasted: ${why}. The user can paste it with Command-V.`,
      };
    }
    await Clipboard.paste({ file });
    return { pasted: toolItem(asset), into: app.name, file: basename(file) };
  });
}
