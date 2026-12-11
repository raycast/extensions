import { useMemo } from "react";
import { FolderGate } from "./components/FolderGate";
import { DuplicatesView } from "./components/DuplicatesView";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <FolderGate>{(folder) => <DuplicatesView root={folder} prefs={prefs} />}</FolderGate>;
}
