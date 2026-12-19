import { useMemo } from "react";
import { ExportContextForm } from "./components/dev/AdvancedDevViews";
import { FolderGate } from "./components/FolderGate";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <FolderGate>{(folder) => <ExportContextForm root={folder} prefs={prefs} />}</FolderGate>;
}
