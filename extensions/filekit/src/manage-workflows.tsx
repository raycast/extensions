import { useMemo } from "react";
import { WorkflowList } from "./components/WorkflowList";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return <WorkflowList prefs={prefs} manage />;
}
