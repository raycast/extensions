import { Icon, MenuBarExtra, updateCommandMetadata } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getMealsDashboard } from "./lib/api/meals";
import { getAuthProvider } from "./lib/auth";
import { mealsAccountKey } from "./lib/meals/drafts";
import { openMealsCommand } from "./lib/meals/navigation";
import {
  currentMonday,
  eatClock,
  eatTime,
  eatToday,
  nextOpeningForWeek,
  submissionDeadline,
} from "./lib/meals/planning";
import { loadMealPlanningState } from "./lib/meals/service";

interface MealsStatusData {
  subtitle: string;
  main?: string;
  meal?: string;
  hasDraft?: boolean;
}

async function loadStatus(): Promise<MealsStatusData> {
  const session = await getAuthProvider().getCachedSession();
  if (!session) return { subtitle: "Connect to iPF OS" };

  const dashboard = await getMealsDashboard();
  const state = await loadMealPlanningState(dashboard, mealsAccountKey(session.subject));
  const today = eatToday();
  const day =
    Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${currentMonday()}T12:00:00Z`)) / 86400000) + 1;
  const choice = dashboard.myCurrentSelection?.items.find((item) => item.day === day);
  const main = choice?.main_name || undefined;
  const meal = main ? [main, choice?.side_name].filter(Boolean).join(" · ") : "No meal selected for today";
  const window = dashboard.windowStatus;

  if (state === "waiting") return { subtitle: "Waiting for menu", main, meal };
  if (state === "submitted") return { subtitle: "Submitted", main, meal };

  const label = state === "draft" ? "Draft saved" : "Menu ready";
  const opensForTarget = nextOpeningForWeek(window, dashboard.nextWeekPlan?.week_start);
  const timing = !window.userAvailable
    ? "Unavailable"
    : !window.canSubmit
      ? opensForTarget
        ? `Opens ${eatTime(window.nextWindowOpen)}`
        : "Selection closed"
      : window.phase === "GRACE"
        ? `Closes ${eatClock(window.graceClosesAt)} EAT`
        : `Due ${eatClock(submissionDeadline(window))} EAT`;
  return { subtitle: `${label} · ${timing}`, main, meal, hasDraft: state === "draft" };
}

async function refreshStatus(): Promise<MealsStatusData> {
  const status = await loadStatus().catch(() => ({ subtitle: "Status unavailable" }));
  await updateCommandMetadata({ subtitle: status.subtitle });
  return status;
}

function MealsStatus() {
  const { data, isLoading } = usePromise(refreshStatus);
  return (
    <MenuBarExtra icon={Icon.Mug} title={data?.main ?? "Meals"} tooltip="iPF OS Meals" isLoading={isLoading}>
      {data?.meal && <MenuBarExtra.Item title={data.meal} />}
      <MenuBarExtra.Item title={data?.subtitle ?? "Checking meals…"} />
      <MenuBarExtra.Item title="My Meals" onAction={() => openMealsCommand("my-meals")} />
      <MenuBarExtra.Item
        title={data?.hasDraft ? "Resume Draft" : "Plan My Meals"}
        onAction={() => openMealsCommand("plan-my-meals")}
      />
    </MenuBarExtra>
  );
}

export default function MealsStatusCommand() {
  return process.platform === "darwin" ? <MealsStatus /> : null;
}
