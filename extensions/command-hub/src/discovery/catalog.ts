import { environment } from "@raycast/api";
import type { Catalog } from "../domain/catalog";
import { discoverApplications } from "./applications";
import { discoverExtensions } from "./extensions";
import { defaultExtensionsRoot, defaultScriptsRoot } from "./paths";
import { discoverScriptCommands } from "./scripts";

export interface CatalogDiscoveryOptions {
  extensionsRoot?: string;
  scriptsRoot?: string;
  excludeExtensionNames?: readonly string[];
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * The catalog is discovered on every cold start and can be refreshed manually.
 * Each adapter is isolated so one broken source does not make the whole Hub unusable.
 */
export async function discoverCatalog(options: CatalogDiscoveryOptions = {}): Promise<Catalog> {
  const [applications, extensions, scripts] = await Promise.allSettled([
    discoverApplications(),
    discoverExtensions(options.extensionsRoot ?? defaultExtensionsRoot(), {
      excludeExtensionNames: [...(options.excludeExtensionNames ?? []), environment.extensionName],
    }),
    discoverScriptCommands(options.scriptsRoot ?? defaultScriptsRoot()),
  ]);

  const warnings: string[] = [];
  const apps =
    applications.status === "fulfilled"
      ? applications.value
      : { applications: [], warnings: [errorMessage(applications.reason)] };
  const commands =
    extensions.status === "fulfilled"
      ? extensions.value
      : { commands: [], warnings: [errorMessage(extensions.reason)] };
  const scriptsResult =
    scripts.status === "fulfilled" ? scripts.value : { scripts: [], warnings: [errorMessage(scripts.reason)] };

  warnings.push(...apps.warnings, ...commands.warnings, ...scriptsResult.warnings);

  return {
    applications: apps.applications,
    commands: commands.commands,
    scripts: scriptsResult.scripts,
    warnings,
    scannedAt: new Date().toISOString(),
  };
}
