import type { Color } from "@raycast/api";
import type { Project } from "../core/project";
import type { ExtensionPreferences } from "../lib/preferences";

/** Everything a source may need from the environment while loading. */
export interface SourceContext {
  scanDirectories: string[];
}

export interface SourceLoadResult {
  projects: Project[];
  /** Non-fatal problems, surfaced to the user instead of failing the search. */
  warnings?: string[];
}

/** Result of a removal attempt, so the UI can pick the right message. */
export type RemoveOutcome =
  /** The entry was deleted from the source's own history. */
  | "removed"
  /** The source no longer lists the project: nothing to delete. */
  | "not-found"
  /** The entry cannot be written back (derived or read-only storage). */
  | "unsupported";

/**
 * A self-contained data source: identity, presentation and loader in one place.
 *
 * Adding an editor means dropping one file in `src/sources` and listing it in
 * `SOURCES` (`src/sources/index.ts`). No lookup table elsewhere has to change.
 */
export interface SourceDefinition<Id extends string = string> {
  /** Stable id, used in `Project.sources` and for badge order. */
  id: Id;
  /** Badge label. */
  label: string;
  /** Badge colour, also the fallback when the source has no bundled icon. */
  color: Color;
  /**
   * Bundled badge icon, referenced by file name from `assets/` — "vscode.png"
   * for `assets/vscode.png`. Shipped with the extension, so it does not depend
   * on the editor being installed locally.
   */
  icon?: string;
  /** Preference checkbox that switches this source on; omit to always run it. */
  preferenceKey?: string;
  /** Custom enabled check, for sources that depend on another preference. */
  isEnabled?(preferences: ExtensionPreferences): boolean;
  /** Editor identity, used to reopen remote workspaces in the right build. */
  app?: {
    name: string;
    bundleId?: string;
    urlScheme: string;
    /**
     * Extra names the application can appear under. Windows reports an app by
     * its executable ("Visual Studio Code"), not by the short name used here,
     * and does not always expose a bundle ID.
     */
    aliases?: string[];
  };
  load(context: SourceContext): Promise<SourceLoadResult>;
  /**
   * Deletes the project from the source's own history.
   *
   * Omit it when the storage cannot be written — scan results, for instance —
   * and the remove action is simply not offered for that source.
   */
  remove?(project: Project): Promise<RemoveOutcome>;
}
