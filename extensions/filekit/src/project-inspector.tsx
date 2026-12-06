import { useMemo } from "react";
import { ProjectView } from "./components/dev/ProjectView";
import { FolderGate } from "./components/FolderGate";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <FolderGate>{(folder) => <ProjectView root={folder} prefs={prefs} />}</FolderGate>;
}
