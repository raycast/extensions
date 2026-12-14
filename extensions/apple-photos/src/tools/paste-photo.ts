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

/** A confirmation older than this names no app: it was left unanswered. */
const CONFIRMED_FOR_MS = 10 * 60 * 1000;

type App = Pick<Application, "name" | "bundleId" | "path">;
type Confirmed = App & { at: number };

/** Whether a stored confirmation is recent; one that can't be read counts as left unanswered. */
function fresh(stored: string): boolean {
  try {
    return Date.now() - (JSON.parse(stored) as Confirmed).at < CONFIRMED_FOR_MS;
  } catch {
    return false;
  }
}

/** Leaves the app a confirmation named for the item, and drops those left unanswered. */
async function confirmApp(uuid: string, app: App) {
  const stored = await LocalStorage.allItems<Record<string, string>>();
  const stale = Object.keys(stored).filter((key) => key.startsWith(CONFIRMED_APP) && !fresh(stored[key]));
  await Promise.all(stale.map((key) => LocalStorage.removeItem(key)));
  const confirmed: Confirmed = { name: app.name, bundleId: app.bundleId, path: app.path, at: Date.now() };
  await LocalStorage.setItem(`${CONFIRMED_APP}${uuid}`, JSON.stringify(confirmed));
}

/** The app the confirmation named for this item a moment ago, if it named one; it names it once. */
async function confirmedApp(uuid: string): Promise<App | undefined> {
  const key = `${CONFIRMED_APP}${uuid}`;
  const stored = await LocalStorage.getItem<string>(key);
  if (!stored) return undefined;
  await LocalStorage.removeItem(key);
  if (!fresh(stored)) return undefined;
  const { name, bundleId, path } = JSON.parse(stored) as Confirmed;
  return { name, bundleId, path };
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
 * pasted elsewhere.
 */
export default function tool(input: Input): Promise<Pasted | Copied> {
  return explained(async () => {
    const [asset, front] = await Promise.all([itemById(fields(input).id), frontmostApp()]);
    const app = (await confirmedApp(asset.uuid)) ?? front;
    const file = await exportForClipboard(asset);
    const now = await getFrontmostApplication();
    if (now.bundleId !== app.bundleId || now.path !== app.path) {
      await Clipboard.copy({ file });
      return {
        copied: toolItem(asset),
        file: basename(file),
        message: `Copied to the clipboard, not pasted: ${app.name} was no longer in front when the ${itemNoun(asset)} was ready. The user can paste it with Command-V.`,
      };
    }
    await Clipboard.paste({ file });
    return { pasted: toolItem(asset), into: app.name, file: basename(file) };
  });
}
