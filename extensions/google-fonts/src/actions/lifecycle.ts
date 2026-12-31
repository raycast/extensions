import { Alert, Clipboard, confirmAlert, Icon, Toast } from "@raycast/api";
import type { Family } from "../types/catalog";
import { errorText, plural } from "../utils/format";
import {
  activateEntry,
  deactivateEntry,
  installToLibrary,
  type LibraryEntry,
  moveIntoLibrary,
  readEntry,
  removeEntry,
  updateInLibrary,
} from "../utils/library";
import { getLogger } from "../utils/logger";
import { failure, showOwnedToast, startToast } from "../utils/toast";

const log = getLogger("Library");

/** Families with an operation in flight. Pushed views share this process, so the grid and Manage share it too. */
const busy = new Set<string>();

/**
 * Runs one font operation with the house toast flow: progress first, then a short result, and on
 * failure the error with Copy Error. One operation per family at a time, so a double Return can't run
 * two updates over each other. `onDone` re-reads install state either way, since a failure can still
 * have changed something.
 */
async function operate(
  name: string,
  progress: string,
  work: () => Promise<Toast.Options>,
  failTitle: string,
  onDone: () => void | Promise<void>,
): Promise<void> {
  const label = progress.replace(/…$/, "");
  if (busy.has(name)) {
    log.info(`Ignored "${label}": an operation on ${name} is still running`);
    const message = `${name} is still being changed. Try again when it finishes.`;
    await showOwnedToast({
      style: Toast.Style.Failure,
      title: `Still working on ${name}`,
      primaryAction: { title: "Copy Error", onAction: () => Clipboard.copy(message) },
    });
    return;
  }
  busy.add(name);
  log.info(label);
  try {
    const toast = await startToast({ style: Toast.Style.Animated, title: progress });
    let result: Toast.Options;
    try {
      result = await work();
    } catch (error) {
      log.error(failTitle, error);
      await toast.finish(failure(failTitle, error));
      return;
    }
    await toast.finish(result);
  } catch (error) {
    log.error(`Toast failed during: ${progress}`, error);
  } finally {
    busy.delete(name);
    try {
      await onDone();
    } catch (error) {
      log.error("Refresh after a font operation failed", error);
    }
  }
}

/** The family's entry as it is on disk now, so an Undo or a late action never acts on a stale copy. */
function currentEntry(name: string): LibraryEntry {
  const entry = readEntry(name);
  if (!entry) throw new Error(`${name} isn't in the library anymore`);
  return entry;
}

type Done = () => void | Promise<void>;

export const installFont = (family: Family, onDone: Done) =>
  operate(
    family.family,
    `Installing ${family.family}…`,
    async () => {
      await installToLibrary(family);
      log.info(`Installed ${family.family}`);
      return { style: Toast.Style.Success, title: `Installed ${family.family}` };
    },
    `Couldn't install ${family.family}`,
    onDone,
  );

export const updateFont = (family: Family, onDone: Done) =>
  operate(
    family.family,
    `Updating ${family.family}…`,
    async () => {
      await updateInLibrary(family, currentEntry(family.family));
      return { style: Toast.Style.Success, title: `Updated ${family.family}` };
    },
    `Couldn't update ${family.family}`,
    onDone,
  );

export const activateFont = (name: string, onDone: Done) =>
  operate(
    name,
    `Activating ${name}…`,
    async () => {
      await activateEntry(currentEntry(name));
      return { style: Toast.Style.Success, title: `Activated ${name}` };
    },
    `Couldn't activate ${name}`,
    onDone,
  );

export const deactivateFont = (name: string, onDone: Done) =>
  operate(
    name,
    `Deactivating ${name}…`,
    async () => {
      await deactivateEntry(currentEntry(name));
      return {
        style: Toast.Style.Success,
        title: `Deactivated ${name}`,
        primaryAction: { title: "Undo", onAction: () => activateFont(name, onDone) },
      };
    },
    `Couldn't deactivate ${name}`,
    onDone,
  );

export const moveFont = (name: string, files: string[], onDone: Done) =>
  operate(
    name,
    `Moving ${name} into Library…`,
    async () => {
      await moveIntoLibrary(name, files);
      return { style: Toast.Style.Success, title: `Moved ${name} into Library` };
    },
    `Couldn't move ${name}`,
    onDone,
  );

/**
 * Update every outdated family, one at a time, under one progress toast with a counter. A family
 * that fails doesn't stop the rest; the result names what failed, with Copy Error for the details.
 */
export async function updateAll(families: Family[], onDone: Done): Promise<void> {
  const queue = families.filter((f) => !busy.has(f.family));
  const skipped = families.length - queue.length;
  if (skipped > 0) log.info(`Update All skipped ${skipped} already being changed`);
  if (queue.length === 0) {
    await showOwnedToast({ style: Toast.Style.Success, title: "Those updates are already running" });
    await onDone();
    return;
  }
  queue.forEach((f) => busy.add(f.family));
  const failures: string[] = [];
  try {
    const toast = await startToast({
      style: Toast.Style.Animated,
      title: `Updating ${plural(queue.length, "family", "families")}…`,
      message: `0 of ${queue.length}`,
    });
    log.info(`Update All: ${queue.length} families`, { families: queue.map((f) => f.family) });
    for (const [i, family] of queue.entries()) {
      toast.update(`${i} of ${queue.length} · ${family.family}`);
      try {
        await updateInLibrary(family, currentEntry(family.family));
        log.info(`Updated ${family.family}`);
      } catch (error) {
        log.error(`Update failed: ${family.family}`, error);
        failures.push(`${family.family}: ${errorText(error)}`);
      }
    }
    const updated = queue.length - failures.length;
    await toast.finish(
      failures.length === 0
        ? {
            style: Toast.Style.Success,
            title: `Updated ${plural(updated, "family", "families")}`,
            message: skipped > 0 ? `${skipped} already being changed` : undefined,
          }
        : {
            style: Toast.Style.Failure,
            title: `Updated ${updated} of ${queue.length}`,
            message: `${plural(failures.length, "family", "families")} failed`,
            primaryAction: { title: "Copy Error", onAction: () => Clipboard.copy(failures.join("\n")) },
          },
    );
  } catch (error) {
    log.error("Update All toast failed", error);
  } finally {
    queue.forEach((f) => busy.delete(f.family));
    try {
      await onDone();
    } catch (error) {
      log.error("Refresh after Update All failed", error);
    }
  }
}

/** Asks first: the folder goes to the Trash, recoverable from there. */
export async function uninstallFont(name: string, entry: LibraryEntry, onDone: Done): Promise<void> {
  const confirmed = await confirmAlert({
    title: `Uninstall ${name}?`,
    message: `Moves ${plural(entry.files.length, "file", "files")} to the Trash.`,
    icon: Icon.Trash,
    primaryAction: { title: "Uninstall", style: Alert.ActionStyle.Destructive },
  });
  if (!confirmed) {
    log.info(`Uninstall of ${name} canceled`);
    return;
  }
  await operate(
    name,
    `Uninstalling ${name}…`,
    async () => {
      await removeEntry(currentEntry(name));
      return { style: Toast.Style.Success, title: `Uninstalled ${name}` };
    },
    `Couldn't uninstall ${name}`,
    onDone,
  );
}
