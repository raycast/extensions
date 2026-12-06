import { useMemo } from "react";
import { FolderGate } from "./components/FolderGate";
import { OrganizeView } from "./components/OrganizeView";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <FolderGate>{(folder) => <OrganizeView root={folder} prefs={prefs} />}</FolderGate>;
}
