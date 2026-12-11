import { useMemo } from "react";
import { DatesForm } from "./components/macos/DatesForm";
import { SelectionGate } from "./components/SelectionGate";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <SelectionGate>{(paths) => <DatesForm paths={paths} prefs={prefs} />}</SelectionGate>;
}
