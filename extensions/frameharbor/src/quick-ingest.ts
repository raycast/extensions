import { launchCommand, LaunchType, showHUD, showToast, Toast } from "@raycast/api";
import { CliError, describeError } from "./cli/errors";
import { locateCli } from "./cli/locate";
import { showError } from "./lib/feedback";
import { formatPercent, oneLine, placeNames } from "./lib/format";
import { decideQuickIngest } from "./lib/quick-ingest";

export default async function Command() {
  const located = await locateCli();
  if (located.status === "invalid_preference") {
    await showToast({
      style: Toast.Style.Failure,
      title: "Configured FrameHarbor CLI could not be used",
      message: `${located.path}: ${located.reason}`,
    });
    return;
  }
  if (located.status === "not_found") return await chooseInList();
  const { cli } = located;
  try {
    const [sources, jobs, config] = await Promise.all([cli.sources(), cli.jobs(), cli.config()]);
    const decision = decideQuickIngest(sources, jobs, config);
    switch (decision.action) {
      case "choose":
        return await chooseInList();
      case "already-running": {
        const { source, progress } = decision.job;
        return await showHUD(`Already ingesting ${oneLine(source.name)}, ${formatPercent(progress.fraction)}`);
      }
      case "start": {
        const { path, name } = decision.source;
        try {
          await cli.startIngest(path, {
            destinations: config.destinations,
            layout: config.layout,
            eject: config.eject,
          });
        } catch (error) {
          // The list shows the plan problems next to the card, with a way to fix them.
          if (error instanceof CliError && error.code === "not_ready") return await chooseInList(path);
          throw error;
        }
        return await showHUD(`Ingesting ${oneLine(name)} to ${placeNames(config.destinations)}`);
      }
    }
  } catch (error) {
    const { title, message } = describeError(error);
    await showHUD(`${title}. ${message}`);
  }
}

async function chooseInList(sourcePath?: string) {
  try {
    await launchCommand({ name: "ingest", type: LaunchType.UserInitiated, context: { sourcePath } });
  } catch (error) {
    await showError(error);
  }
}
