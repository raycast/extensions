import { constants } from "node:fs";
import { access } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { callBridge, homeDirectory, type BridgeDeps } from "./bridge.ts";
import { trashLocation } from "./browse.ts";
import { isSameOrDescendant, observeSelection, type FileSelection } from "./operations.ts";
import { parseCatalog, parseFolderPage, parseLocations } from "./protocol.ts";
import { groupCatalog, type Section } from "./sections.ts";

export type Destination = { name: string; directory: FileSelection; writable: boolean };

/**
 * Reads every page of a folder's subfolders, reporting each page as it arrives.
 * A submenu cannot ask for more rows, so the whole listing loads on open.
 * Returns false when a page fails or the cursor repeats, so the menu can say the list is incomplete.
 */
export async function loadSubfolders(
  deps: BridgeDeps,
  path: string,
  onPage: (folders: Destination[]) => void,
): Promise<boolean> {
  const cursors = new Set<string>();
  let cursor: string | undefined;
  do {
    const outcome = await callBridge("folder.list", { path, cursor }, parseFolderPage, deps);
    if (outcome.kind === "empty") return true;
    if (outcome.kind !== "ok") return false;
    const folders = await Promise.all(
      outcome.value.items
        .filter((entry) => entry.kind === "folder")
        .map(async (entry) => {
          const directory = await observeDestination(entry.path);
          return directory && { name: entry.name, directory, writable: directory.writable };
        }),
    );
    onPage(folders.filter((folder) => folder !== undefined));
    cursor = outcome.value.cursor;
    if (cursor !== undefined) {
      if (cursors.has(cursor)) return false;
      cursors.add(cursor);
    }
  } while (cursor !== undefined);
  return true;
}

/** A read-only folder may still lead to writable subfolders. */
export async function observeDestination(path: string): Promise<(FileSelection & { writable: boolean }) | undefined> {
  if (trashLocation(path, homeDirectory())) return undefined;
  const directory = await observeSelection(path);
  if (!directory?.stat.isDirectory()) return undefined;
  const writable = await access(path, constants.W_OK | constants.X_OK).then(
    () => true,
    () => false,
  );
  return { ...directory, writable };
}

export async function loadShortcuts(deps: BridgeDeps, source: FileSelection) {
  const parent = dirname(dirname(source.path));
  const [pins, locations] = await Promise.all([
    callBridge("work_catalog.list", {}, parseCatalog, deps),
    callBridge("location.list", {}, parseLocations, deps),
  ]);
  const groups: Section<{ name: string; path: string }>[] = [
    { key: "parent", title: "Nearby", items: [{ name: "Parent Folder", path: parent }] },
  ];
  if (pins.kind === "ok") {
    for (const group of groupCatalog(pins.value)) {
      const items = group.items.flatMap((item) =>
        item.kind === "folder" && item.path ? [{ name: item.title, path: item.path }] : [],
      );
      if (items.length) groups.push({ ...group, items });
    }
  }
  if (locations.kind === "ok") groups.push({ key: "locations", title: "Locations", items: locations.value });
  const sections = await Promise.all(
    groups.map(async (group) => {
      const items = await Promise.all(
        group.items.map(async ({ name, path }) => {
          const directory = await observeDestination(path);
          return directory && { name, directory, writable: directory.writable };
        }),
      );
      return { ...group, items: items.filter((item) => item !== undefined) };
    }),
  );
  const incomplete = [pins, locations].some((outcome) => outcome.kind !== "ok" && outcome.kind !== "empty");
  return { sections, incomplete };
}

/** Match aliases, groups and real paths without changing Voyager's ordering. */
export function destinationSections(source: FileSelection, groups: Section<Destination>[], search: string) {
  const seen = new Set([dirname(source.path)]);
  const needle = search.trim().normalize().toLowerCase();
  return groups.flatMap((section) => {
    const items = section.items.filter(({ name, directory }) => {
      const path = resolve(directory.path);
      if (seen.has(path) || isSameOrDescendant(source.path, path)) return false;
      if (![name, path, section.title].some((text) => text.normalize().toLowerCase().includes(needle))) return false;
      seen.add(path);
      return true;
    });
    return items.length ? [{ ...section, items }] : [];
  });
}
