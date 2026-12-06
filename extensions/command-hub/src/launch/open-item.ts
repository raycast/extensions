import { closeMainWindow, environment, launchCommand, LaunchType, open, showInFinder } from "@raycast/api";
import type {
  Catalog,
  DiscoveredApplication,
  DiscoveredRaycastCommand,
  DiscoveredScriptCommand,
} from "../domain/catalog";
import { findCommand } from "../domain/catalog";
import { getItemAvailability, isLaunchable } from "../domain/availability";
import { buildExtensionDeeplink, buildScriptCommandDeeplink, resolveItemTarget } from "../domain/deeplinks";
import type { HubItem } from "../domain/types";

export interface LaunchApi {
  closeMainWindow: typeof closeMainWindow;
  open: typeof open;
  showInFinder: typeof showInFinder;
  launchCommand: typeof launchCommand;
}

const DEFAULT_LAUNCH_API: LaunchApi = { closeMainWindow, open, showInFinder, launchCommand };

function resolveApplicationPath(item: Extract<HubItem, { type: "application" }>, catalog: Catalog): string {
  const bundleId = item.target.bundleId?.toLocaleLowerCase();
  const catalogApp = catalog.applications.find(
    (app) => (bundleId ? app.bundleId?.toLocaleLowerCase() === bundleId : false) || app.path === item.target.path,
  );
  return catalogApp?.path ?? item.target.path;
}

export function catalogEntryLaunchTarget(
  entry: DiscoveredApplication | DiscoveredRaycastCommand | DiscoveredScriptCommand,
): string {
  if ("commandSlug" in entry) {
    return buildScriptCommandDeeplink(entry.commandSlug, {
      raycastVersion: environment.raycastVersion,
      scheme: process.env.RAYCAST_SCHEME,
    });
  }
  if ("extensionName" in entry) {
    return buildExtensionDeeplink(
      entry.ownerOrAuthor,
      entry.extensionName,
      entry.commandName,
      process.env.RAYCAST_SCHEME,
    );
  }
  return entry.path;
}

export async function openCatalogEntry(
  entry: DiscoveredApplication | DiscoveredRaycastCommand | DiscoveredScriptCommand,
  api: LaunchApi = DEFAULT_LAUNCH_API,
): Promise<void> {
  if ("extensionName" in entry) {
    await api.launchCommand({
      name: entry.commandName,
      type: LaunchType.UserInitiated,
      extensionName: entry.extensionName,
      ownerOrAuthorName: entry.ownerOrAuthor,
    });
    return;
  }
  const target = catalogEntryLaunchTarget(entry);
  try {
    await api.closeMainWindow({ clearRootSearch: true });
  } catch {
    // Closing is best effort; open() below is still safe.
  }
  await api.open(target);
}

export function catalogEntryRevealTarget(
  entry: DiscoveredApplication | DiscoveredRaycastCommand | DiscoveredScriptCommand,
): string | undefined {
  if ("manifestPath" in entry) return entry.manifestPath;
  if ("path" in entry) return entry.path;
  return undefined;
}

/**
 * Launches an item through a supported mechanism only:
 * applications/files/URLs via open(), and known Raycast commands via launchCommand.
 * No shell commands are constructed or executed by this extension.
 */
export async function launchItem(item: HubItem, catalog: Catalog, api: LaunchApi = DEFAULT_LAUNCH_API): Promise<void> {
  const availability = getItemAvailability(item, catalog);
  if (!isLaunchable(availability)) {
    throw new Error(availability.message ?? "This item is not available.");
  }

  let target: string;
  switch (item.type) {
    case "application":
      target = resolveApplicationPath(item, catalog);
      break;
    case "raycast-command": {
      const { ownerOrAuthor, extensionName, commandName } = item.target;
      if (ownerOrAuthor && extensionName && commandName) {
        const command = findCommand(catalog, ownerOrAuthor, extensionName, commandName);
        const canonicalLink = buildExtensionDeeplink(
          ownerOrAuthor,
          extensionName,
          commandName,
          process.env.RAYCAST_SCHEME,
        );
        const resolvedLink = resolveItemTarget(item, {
          raycastVersion: environment.raycastVersion,
          scheme: process.env.RAYCAST_SCHEME,
        });
        if (command && resolvedLink === canonicalLink) {
          await api.launchCommand({
            name: command.commandName,
            type: LaunchType.UserInitiated,
            extensionName: command.extensionName,
            ownerOrAuthorName: command.ownerOrAuthor,
          });
          return;
        }
        target = resolvedLink;
        break;
      }
      target = resolveItemTarget(item, {
        raycastVersion: environment.raycastVersion,
        scheme: process.env.RAYCAST_SCHEME,
      });
      break;
    }
    case "script-command":
    case "url":
    case "file":
      target = resolveItemTarget(item, {
        raycastVersion: environment.raycastVersion,
        scheme: process.env.RAYCAST_SCHEME,
      });
      break;
  }

  try {
    await api.closeMainWindow({ clearRootSearch: true });
  } catch {
    // Closing is best effort; open() below is still safe.
  }
  await api.open(target);
}

export async function revealItem(item: HubItem, catalog: Catalog, api: LaunchApi = DEFAULT_LAUNCH_API): Promise<void> {
  switch (item.type) {
    case "application":
    case "file":
    case "script-command":
      await api.showInFinder(item.target.path);
      break;
    case "raycast-command": {
      const { ownerOrAuthor, extensionName, commandName } = item.target;
      if (ownerOrAuthor && extensionName && commandName) {
        const command = findCommand(catalog, ownerOrAuthor, extensionName, commandName);
        if (command) await api.showInFinder(command.manifestPath);
      }
      break;
    }
    case "url":
      break;
  }
}

export function itemLaunchTarget(item: HubItem): string {
  return resolveItemTarget(item, {
    raycastVersion: environment.raycastVersion,
    scheme: process.env.RAYCAST_SCHEME,
  });
}
