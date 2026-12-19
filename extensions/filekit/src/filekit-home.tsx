import { useMemo } from "react";
import { HomeView } from "./components/home/HomeView";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <HomeView prefs={prefs} />;
}
