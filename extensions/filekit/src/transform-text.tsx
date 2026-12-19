import { useMemo } from "react";
import { TransformView } from "./components/dev/TransformView";
import { SelectionGate } from "./components/SelectionGate";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <SelectionGate>{(paths) => <TransformView paths={paths} prefs={prefs} />}</SelectionGate>;
}
