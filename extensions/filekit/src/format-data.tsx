import { useMemo } from "react";
import { FormatDataView } from "./components/dev/FormatDataView";
import { SelectionGate } from "./components/SelectionGate";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <SelectionGate>{(paths) => <FormatDataView path={paths[0]} prefs={prefs} />}</SelectionGate>;
}
