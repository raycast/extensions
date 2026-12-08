import type { Color } from "@raycast/api";
import type { Project } from "../core/project";
import { createProject } from "../core/project";
import { globalStorageDirectory, sharedStateDatabases } from "../lib/editor-paths";
import { readRecentEntries, removeRecentEntry } from "../lib/recent-entries";
import type { SourceId } from "./index";
import type { RemoveOutcome, SourceDefinition } from "./types";

export interface VscodeFamilyOptions<Id extends string> {
  id: Id;
  label: string;
  /** Bundled badge icon in `assets/`. */
  icon: string;
  color: Color;
  /** Preference checkbox, mirroring the entry in `package.json`. */
  preferenceKey: Extract<keyof Preferences, string>;
  /** `product.nameShort` of the build: its folder under Application Support. */
  storageFolder: string;
  bundleId: string;
  urlScheme: string;
  /** How the application may be named on Windows, where bundle IDs are absent. */
  aliases: string[];
}

/**
 * VS Code and its forks share one history format, so a new fork only has to
 * declare its identity. Editors with a different storage format (Zed's SQLite
 * database, JetBrains' XML, …) write their own `SourceDefinition` instead.
 */
export function vscodeFamilySource<const Id extends string>(options: VscodeFamilyOptions<Id>): SourceDefinition<Id> {
  return {
    id: options.id,
    label: options.label,
    icon: options.icon,
    color: options.color,
    preferenceKey: options.preferenceKey,
    app: { name: options.label, bundleId: options.bundleId, urlScheme: options.urlScheme, aliases: options.aliases },
    async load() {
      const entries = await readRecentEntries(
        globalStorageDirectory(options.storageFolder),
        sharedStateDatabases(options.storageFolder),
      );

      return {
        projects: entries.map((entry) =>
          createProject({
            path: entry.path,
            kind: entry.kind,
            // The factory is the registration point: the id is known to be a source.
            source: options.id as SourceId,
            rank: entry.rank,
            remote: entry.remote,
          }),
        ),
      };
    },
    remove(project: Project): Promise<RemoveOutcome> {
      return removeRecentEntry(
        globalStorageDirectory(options.storageFolder),
        project.id,
        sharedStateDatabases(options.storageFolder),
      );
    },
  };
}
