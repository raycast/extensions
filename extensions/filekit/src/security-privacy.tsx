import { useMemo } from "react";
import { SecurityToolkit } from "./components/security/SecurityToolkit";
import { SelectionGate } from "./components/SelectionGate";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <SelectionGate fallbackToFolder>{(paths) => <SecurityToolkit paths={paths} prefs={prefs} />}</SelectionGate>;
}
