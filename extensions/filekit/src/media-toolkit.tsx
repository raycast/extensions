import { useMemo } from "react";
import { MediaToolkit } from "./components/media/MediaToolkit";
import { SelectionGate } from "./components/SelectionGate";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <SelectionGate>{(paths) => <MediaToolkit paths={paths} prefs={prefs} />}</SelectionGate>;
}
