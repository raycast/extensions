import { getOpenTodoClient } from "../api/instance";
import { getCurrentQuarterSector, getCurrentWeekSector } from "../lib/dates";
import { safeText } from "../lib/e2ee";

type Input = {
  /** Period: "quarter" (current quarter), "week" (current week), or explicit YYYY-Qn / YYYY-Www */
  period?: string;
};

export default async function getObjectivesTool(input: Input = {}) {
  const period =
    !input.period || input.period === "quarter"
      ? getCurrentQuarterSector()
      : input.period === "week"
        ? getCurrentWeekSector()
        : input.period;
  const list = await getOpenTodoClient().listObjectives({ period });
  return {
    period,
    objectives: list
      .filter((o) => !o.deleted_at)
      .map((o) => ({
        id: o.id,
        title: safeText(o.title),
        done: Boolean(o.done_at && o.done_at > 0),
      })),
  };
}
