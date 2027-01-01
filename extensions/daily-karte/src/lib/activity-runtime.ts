import { getWidgetSession } from "../auth";
import { readWidgetRecords } from "./activity-query";
import { buildViews, periodBounds } from "./activity-views";

async function liveActivity(period: "day" | "week" | "recent") {
  const now = Date.now();
  const session = await getWidgetSession();
  if (!session) return null;
  const { from, through } = periodBounds(now, period);
  const records = await readWidgetRecords(session, from, through);
  return buildViews(records, now);
}
export const loadLiveWeek = () => liveActivity("week");
export const loadDayWidget = () => liveActivity("day");
export const loadWeekWidget = () => liveActivity("recent");
