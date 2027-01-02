import { useMemo } from "react";
import { FolderGate } from "./components/FolderGate";
import { SelectFilesForm } from "./components/SelectFilesForm";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <FolderGate>{(folder) => <SelectFilesForm root={folder} prefs={prefs} />}</FolderGate>;
}
