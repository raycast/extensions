import { LaunchProps, showHUD, showToast, Toast } from "@raycast/api";
import { truncate, formatHudSuccess } from "./core/formatters";
import { parseAlarmInput } from "./core/parser";
import { initialize, openManage, quickAdd, report } from "./lib/preferences";
export default async function Command({
  arguments: { query },
}: LaunchProps<{ arguments: { query: string } }>) {
  try {
    initialize();
    const parsed = parseAlarmInput(query);
    if (!parsed.ok) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Couldn't read \"" + truncate(query, 24) + '"',
        message:
          parsed.code === "no_time"
            ? "Try 30m, 7:30am, 明早7点"
            : parsed.message,
        primaryAction: {
          title: "Open in Alarm Form",
          onAction: () => openManage({ newAlarm: true, query }),
        },
      });
      return;
    }
    await showHUD(formatHudSuccess(await quickAdd(query)));
  } catch (e) {
    await report(e);
  }
}
