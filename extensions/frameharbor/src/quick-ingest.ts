import { launchCommand, LaunchType, showHUD } from "@raycast/api";
import { CliError, describeError } from "./cli/errors";
import { locateCli } from "./cli/locate";
import { formatPercent, oneLine, placeNames } from "./lib/format";
import { decideQuickIngest } from "./lib/quick-ingest";

export default async function Command() {
  const cli = await locateCli();
  if (!cli) return chooseInList();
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
          await cli.startIngest(path, { eject: config.eject });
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

function chooseInList(sourcePath?: string) {
  return launchCommand({ name: "ingest", type: LaunchType.UserInitiated, context: { sourcePath } });
}
