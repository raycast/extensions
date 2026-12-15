import { LaunchProps } from "@raycast/api";
import { FocusProjects } from "./components/FocusProjects";
import { parseDuration } from "./lib/model";

interface Arguments {
  project?: string;
  duration?: string;
}

/** "Focus on Project": pick a project and a duration; "focus acme 2h" starts at once when one project matches. */
export default function Focus(props: LaunchProps<{ arguments: Arguments }>) {
  const { project = "", duration = "" } = props.arguments;
  return <FocusProjects query={project} minutes={parseDuration(duration) ?? undefined} />;
}
