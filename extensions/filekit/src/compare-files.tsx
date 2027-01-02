import { useMemo } from "react";
import { CompareView } from "./components/dev/CompareView";
import { SelectionGate } from "./components/SelectionGate";
import { getPrefs } from "./lib/prefs";

/** Two selected files are compared with each other; one selected file is compared with the clipboard. */
export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <SelectionGate>{(paths) => <CompareView paths={paths.slice(0, 2)} prefs={prefs} />}</SelectionGate>;
}
