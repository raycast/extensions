import { useMemo } from "react";
import { FolderGate } from "./components/FolderGate";
import { CleanupView } from "./components/CleanupView";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <FolderGate>{(folder) => <CleanupView root={folder} prefs={prefs} />}</FolderGate>;
}
