import { useMemo } from "react";
import { TagsView } from "./components/macos/TagsView";
import { SelectionGate } from "./components/SelectionGate";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <SelectionGate>{(paths) => <TagsView paths={paths} prefs={prefs} />}</SelectionGate>;
}
