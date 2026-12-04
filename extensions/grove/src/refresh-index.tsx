import { environment, LaunchType, showHUD, showToast, Toast } from "@raycast/api";
import { refreshIndex } from "./core/index/service";
import { loadMachineTools } from "./core/launch/machine";
import { dataDir, describeRefresh, errorText, groveLog, preferences } from "./ui/grove";

/**
 * Full rescan of the catalog and a new tool lookup. Raycast also runs this in the background
 * every two hours (see "interval" in package.json); then it shows nothing and only logs.
 */
export default async function RefreshIndexCommand() {
  const background = environment.launchType === LaunchType.Background;
  const dir = dataDir();
  const log = groveLog();
  const toast = background
    ? undefined
    : await showToast({ style: Toast.Style.Animated, title: "Rescanning Grove's catalog…" });
  try {
    const [result] = await Promise.all([
      refreshIndex(dir, { mode: "full", includeVsRecent: preferences().includeVsRecent }),
      loadMachineTools(dir, { force: true }).catch((e) => log.error("Looking up tools failed", e)),
    ]);
    log.write(`Refresh (${background ? "background" : "manual"}): ${result.action}, ${describeRefresh(result)}`);
    if (!toast) {
      return;
    }
    if (result.action === "noConfig") {
      toast.style = Toast.Style.Failure;
      toast.title = "grove.json can't be used";
      toast.message = result.problems.join("\n");
    } else if (result.action === "locked") {
      toast.style = Toast.Style.Failure;
      toast.title = "Another scan is still running";
    } else {
      await showHUD(`Grove indexed ${describeRefresh(result)}`);
    }
  } catch (error) {
    log.error("Refresh failed", error);
    if (toast) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not refresh the index";
      toast.message = errorText(error);
    }
  }
}
