import { Icon } from "@raycast/api";
import { dirname } from "node:path";
import type { FileAction } from "../file-action-types";
import { SmartRenameView, SuggestFoldersView, SummaryView } from "./AskViews";

/** Optional-AI actions for File Actions and Home. They work with built-in rules too. */
export function intelligenceFileActions(): FileAction[] {
  return [
    {
      id: "smart-rename",
      section: "File Management",
      title: "Smart Rename…",
      icon: Icon.Wand,
      keywords: ["ai", "name", "title", "suggest"],
      applies: (i) => i.folders === 0,
      view: (p, prefs) => <SmartRenameView paths={p} prefs={prefs} />,
    },
    {
      id: "suggest-folders",
      section: "File Management",
      title: "Suggest Folders…",
      icon: Icon.Folder,
      keywords: ["ai", "sort", "classify", "categorize", "organize"],
      view: (p, prefs) =>
        p.length === 1 ? (
          <SuggestFoldersView paths={p} root={p[0]} prefs={prefs} />
        ) : (
          <SuggestFoldersView paths={p} root={dirname(p[0])} prefs={prefs} />
        ),
    },
    {
      id: "summarize",
      section: "Developer Tools",
      title: "Summarize",
      icon: Icon.Text,
      keywords: ["ai", "summary", "tldr", "key facts"],
      applies: (i) => i.paths.length === 1 && i.folders === 0,
      view: (p) => <SummaryView path={p[0]} />,
    },
  ];
}
