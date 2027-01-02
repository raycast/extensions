import { useMemo } from "react";
import { ManifestView } from "./components/dev/ManifestView";
import { SelectionGate } from "./components/SelectionGate";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <SelectionGate fallbackToFolder>{(paths) => <ManifestView paths={paths} prefs={prefs} />}</SelectionGate>;
}
