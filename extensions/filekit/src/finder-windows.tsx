import { useMemo } from "react";
import { FinderWindowsView } from "./components/macos/FinderWindowsView";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <FinderWindowsView prefs={prefs} />;
}
