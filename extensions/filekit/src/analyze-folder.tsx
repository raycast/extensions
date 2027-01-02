import { useMemo } from "react";
import { FolderGate } from "./components/FolderGate";
import { AnalyzeView } from "./components/AnalyzeView";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <FolderGate>{(folder) => <AnalyzeView root={folder} prefs={prefs} />}</FolderGate>;
}
