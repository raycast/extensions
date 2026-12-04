import {
  LaunchType,
  LocalStorage,
  environment,
  getPreferenceValues,
  launchCommand,
  openCommandPreferences,
  showHUD,
} from "@raycast/api";
import { getMealsDashboard, getMealsProfile } from "./lib/api/meals";
import { getAuthProvider } from "./lib/auth";
import { mealsAccountKey } from "./lib/meals/drafts";
import { openMealsCommand } from "./lib/meals/navigation";
import { addDays, currentMonday, eatToday, submissionDeadline } from "./lib/meals/planning";
import { showMealReminder, type MealReminder } from "./lib/meals/reminder-alert";
import { loadMealPlanningState } from "./lib/meals/service";

const checkpoints = ["09:00", "14:00", "16:00"];

function dueReminder(now: Date, deadline?: string) {
  const date = eatToday(now);
  if (date !== addDays(currentMonday(now), 4)) return;

  const officeClose = Date.parse(`${date}T17:00:00+03:00`);
  const expiresAt = Math.min(officeClose, deadline ? Date.parse(deadline) : officeClose);
  const time = now.getTime();
  if (!(time < expiresAt)) return;

  const times = checkpoints.map((checkpoint) => Date.parse(`${date}T${checkpoint}:00+03:00`));
  const index = times.findLastIndex((checkpoint) => time >= checkpoint);
  if (index === -1) return;
  const next = times[index + 1];
  return { date, time: times[index], snoozeUntil: next < expiresAt ? checkpoints[index + 1] : undefined };
}

type ReminderHistory = { date: string; shown: Record<string, number> };

function readHistory(raw: string | undefined, date: string): ReminderHistory {
  try {
    const parsed = raw ? JSON.parse(raw) : undefined;
    if (parsed?.date === date && parsed.shown && typeof parsed.shown === "object") return parsed;
  } catch {
    // Replace invalid or outdated history on the next reminder.
  }
  return { date, shown: {} };
}

export default async function MealReminders() {
  const isBackground = environment.launchType === LaunchType.Background;
  if (process.platform !== "darwin") {
    if (!isBackground) await showHUD("Meal Reminders is available on macOS");
    return;
  }
  if (environment.isDevelopment && !isBackground) {
    const friday = addDays(currentMonday(), 4);
    const reminder = {
      weekStart: addDays(friday, 3),
      deadline: `${friday}T17:00:00+03:00`,
      hasDraft: true,
      snoozeUntil: "14:00",
    };
    if (await showMealReminder(reminder)) {
      await openMealsCommand("plan-my-meals");
    }
    return;
  }
  const { desktopReminders } = getPreferenceValues<{ desktopReminders?: boolean }>();
  if (!isBackground) {
    if (desktopReminders) await showHUD("Meal reminders run Fridays from 09:00 EAT");
    else await openCommandPreferences();
    return;
  }
  if (!desktopReminders || !dueReminder(new Date())) return;

  const session = await getAuthProvider().getCachedSession();
  if (!session) return;
  const account = mealsAccountKey(session.subject);
  const dashboard = await getMealsDashboard();
  const { nextWeekPlan: target, windowStatus: window } = dashboard;
  if (!target || target.id !== window.weeklyPlanId || !window.canSubmit || !window.userAvailable) return;
  if (dashboard.myNextSelection?.weekly_plan_id === target.id) return;

  const deadline = submissionDeadline(window);
  const current = dueReminder(new Date(), deadline);
  if (!current) return;
  const key = `ipfos.meals.reminder:${encodeURIComponent(account)}`;
  const history = readHistory(await LocalStorage.getItem<string>(key), current.date);
  if (history.shown[target.id] >= current.time) return;

  const profile = await getMealsProfile();
  if (!profile.reminders) return;
  const state = await loadMealPlanningState(dashboard, account);
  if (state !== "ready" && state !== "draft") return;
  const due = dueReminder(new Date(), deadline);
  if (!due || due.date !== current.date) return;

  // Record before displaying so a timed-out background run cannot repeat this checkpoint.
  await LocalStorage.setItem(key, JSON.stringify({ ...history, shown: { ...history.shown, [target.id]: due.time } }));
  const reminder: MealReminder = {
    weekStart: target.week_start,
    deadline,
    hasDraft: state === "draft",
    snoozeUntil: due.snoozeUntil,
  };
  try {
    // Raycast presents alerts only in foreground commands.
    await launchCommand({ name: "plan-my-meals", type: LaunchType.UserInitiated, context: { reminder } });
  } catch (error) {
    await LocalStorage.setItem(key, JSON.stringify(history));
    throw error;
  }
}
