import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  Toast,
  showToast,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { freshnessLabel, useFetchedAt } from "./hooks/useFetchedAt";
import { checkInHabit, listHabits } from "./api/habits";
import type { RitualHabit } from "./api/types";
import { EmptyState } from "./components/EmptyState";
import { resolveCli } from "./preferences";

const SLOTS = ["morning", "night", "anytime"] as const;

export default function Habits() {
  const { data, isLoading, error, revalidate } = useCachedPromise(
    () => listHabits(resolveCli()),
    [],
    {
      initialData: [],
      keepPreviousData: true,
      onError: async (error) => {
        await showToast({
          style: Toast.Style.Failure,
          title: "Ritual",
          message: error.message,
        });
      },
    },
  );

  /// Same indicator as the task lists: `keepPreviousData` keeps yesterday's
  /// rows on screen while today's are read.
  const { fetchedAt, isStale } = useFetchedAt(isLoading);
  const freshness = freshnessLabel(fetchedAt, isStale);

  async function checkIn(habit: RitualHabit) {
    try {
      const result = await checkInHabit(resolveCli(), habit.id, habit.slot);
      revalidate();
      // `changed` was ignored here entirely, so checking in something already
      // checked in reported success.
      await showToast({
        style: result.changed ? Toast.Style.Success : Toast.Style.Failure,
        title: result.changed ? "Checked in" : "Already checked in",
        message: habit.title,
      });
    } catch (e) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Couldn't check in",
        message: (e as Error).message,
      });
    }
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter today's habits"
      // The extension reads the LOCAL store through the CLI, so this says when
      // it was read from this Mac, not when it last reached the server.
      navigationTitle={freshness ? `Habits · ${freshness}` : "Habits"}
    >
      {SLOTS.map((slot) => {
        const rows = (data ?? []).filter((h) => h.slot === slot);
        if (rows.length === 0) return null;
        return (
          <List.Section
            key={slot}
            title={slot[0].toUpperCase() + slot.slice(1)}
          >
            {rows.map((habit) => (
              // A habit in two routines yields two rows; the id alone would
              // collide, which is why the CLI keys them by habit AND slot.
              <List.Item
                key={`${habit.id}-${habit.slot}`}
                icon={
                  habit.doneToday
                    ? { source: Icon.CheckCircle, tintColor: Color.Green }
                    : Icon.Circle
                }
                title={habit.title}
                accessories={
                  habit.weekTarget > 1
                    ? [
                        {
                          tag: {
                            value: `${habit.weekDone}/${habit.weekTarget} this week`,
                          },
                        },
                      ]
                    : []
                }
                actions={
                  <ActionPanel>
                    {!habit.doneToday && (
                      <Action
                        title="Check In"
                        icon={Icon.CheckCircle}
                        onAction={() => checkIn(habit)}
                      />
                    )}
                    <Action.CopyToClipboard
                      title="Copy Title"
                      content={habit.title}
                    />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        );
      })}
      <EmptyState
        error={error}
        emptyTitle="No routine habits today"
        emptyIcon={Icon.Sunrise}
      />
    </List>
  );
}
