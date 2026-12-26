import { useMemo } from "react";
import { PdfToolkit } from "./components/pdf/PdfToolkit";
import { SelectionGate } from "./components/SelectionGate";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <SelectionGate>{(paths) => <PdfToolkit paths={paths} prefs={prefs} />}</SelectionGate>;
}
