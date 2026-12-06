import { type LaunchProps } from "@raycast/api";
import { useMemo } from "react";
import { SpotlightView } from "./components/macos/SpotlightView";
import { getPrefs } from "./lib/prefs";

export default function Command(props: LaunchProps<{ arguments: { query?: string } }>) {
  const prefs = useMemo(getPrefs, []);
  return <SpotlightView initial={props.arguments.query ?? ""} prefs={prefs} />;
}
