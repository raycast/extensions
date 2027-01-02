import { useMemo } from "react";
import { TreeView } from "./components/dev/TreeView";
import { FolderGate } from "./components/FolderGate";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <FolderGate>{(folder) => <TreeView root={folder} prefs={prefs} />}</FolderGate>;
}
