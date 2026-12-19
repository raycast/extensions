import { useMemo } from "react";
import { ConvertList } from "./components/ConvertList";
import { SelectionGate } from "./components/SelectionGate";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <SelectionGate>{(paths) => <ConvertList paths={paths} prefs={prefs} />}</SelectionGate>;
}
