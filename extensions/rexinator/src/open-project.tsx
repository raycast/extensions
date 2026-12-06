import {
  closeMainWindow,
  getPreferenceValues,
  launchCommand,
  LaunchProps,
  LaunchType,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { log } from "./lib/log";
import { findRexProject } from "./lib/rex";
import { openRexProject, rexClient } from "./lib/rex-open";

interface Preferences {
  rexPath?: string;
  autoStart: boolean;
}

export default async function Command(props: LaunchProps<{ arguments: { project: string } }>) {
  const query = props.arguments.project?.trim() ?? "";
  const prefs = getPreferenceValues<Preferences>();
  log("open-project", { query });

  try {
    const project = findRexProject(await rexClient(prefs.rexPath).projects(), query);
    if (!project) {
      // No unique match: hand over to the list, pre-filtered with what was typed.
      await launchCommand({
        name: "projects",
        type: LaunchType.UserInitiated,
        arguments: { project: query },
      });
      return;
    }

    await closeMainWindow({ clearRootSearch: true });
    const outcome = await openRexProject(project, prefs);
    log("open-project outcome", outcome);
    if (outcome.kind === "focused") await showHUD(`rex: ${project.displayName}`);
    else if (outcome.kind === "started") await showHUD(`rex: started ${project.displayName}`);
    else await showHUD(`rex: ${project.displayName} is not running`);
  } catch (error) {
    log(`open-project failed for ${query}`, error);
    await showToast({
      style: Toast.Style.Failure,
      title: `Could not open ${query}`,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
