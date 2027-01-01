import type {
  Activity,
  ListActivitiesParams,
  ListActivitiesResponse,
} from "./api/types";

type FetchActivities = (
  params: ListActivitiesParams,
) => Promise<ListActivitiesResponse>;

function tomorrow(day: string) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

export async function loadWorkoutAgenda(
  day: string,
  fetchActivities: FetchActivities,
) {
  const future = { from: tomorrow(day), completed: "false", limit: 1 };
  const [today, latestPlanned] = await Promise.all([
    fetchActivities({ from: day, to: day, limit: 12 }),
    fetchActivities(future),
  ]);
  // The endpoint sorts newest first. Its last row is the nearest future plan;
  // do not mistake the end of a long training plan for the next workout.
  const nearest =
    latestPlanned.total > 1
      ? await fetchActivities({ ...future, offset: latestPlanned.total - 1 })
      : latestPlanned;
  return {
    day,
    activities: today.activities,
    total: today.total,
    next: nearest.activities[0] as Activity | undefined,
  };
}

export function workoutDayLabel(date: string, today: string) {
  const day = date.slice(0, 10);
  if (day === today) return "Today";
  if (day === tomorrow(today)) return "Tomorrow";
  return new Date(`${day}T12:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(day.slice(0, 4) !== today.slice(0, 4)
      ? { year: "numeric" as const }
      : {}),
  });
}
