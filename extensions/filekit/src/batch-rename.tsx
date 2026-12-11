import { useMemo } from "react";
import { BatchRenameForm } from "./components/BatchRenameForm";
import { SelectionGate } from "./components/SelectionGate";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <SelectionGate>{(paths) => <BatchRenameForm paths={paths} prefs={prefs} />}</SelectionGate>;
}
