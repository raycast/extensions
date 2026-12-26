import { useMemo } from "react";
import { AskFileKit } from "./components/intelligence/AskViews";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <AskFileKit prefs={prefs} />;
}
