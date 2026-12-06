import { useMemo } from "react";
import { SearchView } from "./components/dev/SearchView";
import { SelectionGate } from "./components/SelectionGate";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <SelectionGate fallbackToFolder>{(paths) => <SearchView paths={paths} prefs={prefs} />}</SelectionGate>;
}
