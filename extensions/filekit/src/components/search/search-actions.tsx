import { Icon } from "@raycast/api";
import type { FileAction } from "../file-action-types";
import { AdvancedSearchForm, SimilarView } from "./SearchViews";

const oneFolder = (i: { paths: string[]; folders: number }) => i.paths.length === 1 && i.folders === 1;

/** Discovery actions for a selected folder. */
export function searchFileActions(): FileAction[] {
  return [
    {
      id: "search-here",
      section: "File Management",
      title: "Advanced Search in This Folder…",
      icon: Icon.Filter,
      keywords: ["find", "query", "filter", "spotlight"],
      applies: oneFolder,
      view: (p, prefs) => <AdvancedSearchForm prefs={prefs} initialFolder={p[0]} />,
    },
    {
      id: "find-similar",
      section: "File Management",
      title: "Find Similar Files…",
      icon: Icon.TwoPeople,
      keywords: ["similar", "images", "names", "identical", "folders", "broken", "links", "duplicates"],
      applies: oneFolder,
      view: (p, prefs) => <SimilarView root={p[0]} prefs={prefs} />,
    },
  ];
}
