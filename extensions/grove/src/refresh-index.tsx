import { environment, LaunchProps, LaunchType, showHUD, showToast, Toast } from "@raycast/api";
import { refreshIndex } from "./core/index/service";
import { loadMachineTools } from "./core/launch/machine";
import { dataDir, describeRefresh, errorText, groveLog, preferences } from "./ui/grove";
import type { ScanReason } from "./ui/useGrove";

/**
 * Full rescan of the catalog and a new tool lookup. Raycast also runs this in the background
 * every two hours once background refresh is on (see "interval" in package.json), and Search
 * and Browse launch it in the background when a full scan is due: a no-view command runs to the
 * end, while a view is unloaded when its window closes. In the background it only logs.
 */
export default async function RefreshIndexCommand(props: LaunchProps<{ launchContext: { reason?: ScanReason } }>) {
  const background = environment.launchType === LaunchType.Background;
  const requested = props.launchContext?.reason;
  const how = !background
    ? "manual"
    : requested === "open"
      ? "on open"
      : requested === "rescan"
        ? "on Refresh"
        : "background";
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
    log.write(`Refresh (${how}): ${result.action}, ${describeRefresh(result)}`);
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
