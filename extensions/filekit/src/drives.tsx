import { useMemo } from "react";
import { DrivesView } from "./components/macos/DrivesView";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <DrivesView prefs={prefs} />;
}
