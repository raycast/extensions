import {
  getActivities,
  getHealthMetrics,
  getNutrition,
  getWidgetTrainingStatus,
} from "./api/client";
import { useWidgetData } from "./widget-data";
import { loadWorkoutAgenda } from "./widget-agenda";
import {
  WIDGET_REFRESH_MS,
  TRAINING_SNAPSHOT_KEY,
  RECOVERY_SNAPSHOT_KEY,
} from "./widget-store";

export function useTrainingSnapshot() {
  return useWidgetData(
    TRAINING_SNAPSHOT_KEY,
    getWidgetTrainingStatus,
    WIDGET_REFRESH_MS,
  );
}

export function useRecoverySnapshot() {
  return useWidgetData(
    RECOVERY_SNAPSHOT_KEY,
    (day) =>
      getHealthMetrics({
        from: day,
        to: day,
        metrics: ["sleepDurationSec", "hrvMs", "restingHR"],
      }),
    WIDGET_REFRESH_MS,
  );
}

export function useTodayWorkouts() {
  return useWidgetData(
    "today-and-next-workouts",
    // The API hides a paired plan once its completed activity is available.
    (day) => {
      // Share a deadline across the initial queries and the next-plan page so
      // slow requests finish before Raycast's 30-second widget timeout.
      const signal = AbortSignal.timeout(20_000);
      return loadWorkoutAgenda(day, (params) => getActivities(params, signal));
    },
    WIDGET_REFRESH_MS,
  );
}

export function useNutritionSnapshot() {
  return useWidgetData(
    "nutrition-snapshot",
    async (date) => {
      const result = await getNutrition(date);
      return { day: result.days.find((day) => day.date === date) };
    },
    WIDGET_REFRESH_MS,
  );
}
