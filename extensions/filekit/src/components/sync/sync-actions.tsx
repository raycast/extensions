import { Icon } from "@raycast/api";
import type { FileAction } from "../file-action-types";
import { ComparisonView, SyncSetupForm } from "./CompareSyncViews";

/** Folder comparison and sync for the Finder selection. Only FileKit Home offers these. */
export function syncFileActions(): FileAction[] {
  return [
    {
      id: "compare-folders",
      section: "File Management",
      title: "Compare Folders",
      icon: Icon.Sidebar,
      keywords: ["diff", "sync", "backup", "mirror"],
      applies: (i) => i.paths.length === 2 && i.folders === 2,
      view: (p, prefs) => (
        <ComparisonView
          spec={{ source: p[0], dest: p[1], mode: "update", method: "quick", conflicts: "skip", ignore: [] }}
          prefs={prefs}
        />
      ),
    },
    {
      id: "sync-folder",
      section: "File Management",
      title: "Sync This Folder To…",
      icon: Icon.ArrowClockwise,
      keywords: ["backup", "mirror", "copy", "sync"],
      applies: (i) => i.paths.length === 1 && i.folders === 1,
      view: (p, prefs) => <SyncSetupForm prefs={prefs} source={p[0]} />,
    },
  ];
}
