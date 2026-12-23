import {
  MenuBarExtra,
  Icon,
  launchCommand,
  LaunchType,
  confirmAlert,
  Alert,
  showToast,
  Toast,
  Color,
  open,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { AbsenceResponse, TimeEntryResponse } from "./hakuna-api";
import { formatDuration, todayLocalDate } from "./duration";
import { elapsedSeconds, useTodayWorktime } from "./worktime";

function absenceMenuIcon(absence: AbsenceResponse) {
  if (absence.absence_type.is_vacation) return Icon.AirplaneTakeoff;
  if (absence.absence_type.grants_work_time) return Icon.PauseFilled;
  return Icon.Leaf;
}

function isTodayInAbsence(absence: AbsenceResponse, today: string): boolean {
  return absence.start_date <= today && today <= absence.end_date;
}

export default function Command() {
  const {
    client,
    overview,
    durationFormat,
    activeTimer,
    timerStart,
    timeEntries,
    entriesSeconds,
    isLoading: isLoadingWorktime,
    refresh: refreshAll,
  } = useTodayWorktime();

  const { data: absences, isLoading: isLoadingAbsences } = useCachedPromise(
    async () => {
      const year = new Date().getFullYear();
      return await client.getAbsences(year);
    },
  );

  const worktime =
    timeEntries != null
      ? formatDuration(
          entriesSeconds + elapsedSeconds(timerStart, Date.now()),
          durationFormat,
        )
      : undefined;

  const isLoading = isLoadingWorktime || isLoadingAbsences;

  const handleStopTimer = async () => {
    try {
      const stopped = await client.stopTimer();
      await showToast({
        style: Toast.Style.Success,
        title: "Timer Stopped",
        message: `Stopped at ${stopped.end_time}`,
      });
      refreshAll();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to stop timer",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const handleCancelTimer = async () => {
    if (
      await confirmAlert({
        title: "Cancel Timer",
        message:
          "Are you sure you want to cancel the current timer? This cannot be undone.",
        primaryAction: {
          title: "Cancel Timer",
          style: Alert.ActionStyle.Destructive,
        },
      })
    ) {
      try {
        await client.deleteTimer();
        await showToast({
          style: Toast.Style.Success,
          title: "Timer Cancelled",
        });
        refreshAll();
      } catch (error) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Failed to cancel timer",
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
  };

  const todaysAbsences = (absences ?? []).filter((a) =>
    isTodayInAbsence(a, todayLocalDate()),
  );

  const timeEntryItem = (entry: TimeEntryResponse) => (
    <MenuBarExtra.Item
      key={entry.id}
      title={entry.task?.name ?? "Entry"}
      subtitle={`${entry.start_time}–${entry.end_time ?? "…"} (${entry.duration})`}
      onAction={async () => {
        await launchCommand({
          name: "time-entry",
          type: LaunchType.UserInitiated,
          context: { timeEntry: entry },
        });
      }}
    />
  );

  return (
    <MenuBarExtra
      icon={
        activeTimer ? { source: Icon.Clock, tintColor: Color.Blue } : Icon.Clock
      }
      title={worktime || "00:00"}
      isLoading={isLoading}
      tooltip="Hakuna Overview"
    >
      <MenuBarExtra.Section title="Timer">
        {activeTimer ? (
          <>
            <MenuBarExtra.Item
              title={activeTimer.task?.name ?? "Timer"}
              subtitle={activeTimer.project?.name}
              onAction={async () => {
                await launchCommand({
                  name: "timer",
                  type: LaunchType.UserInitiated,
                });
              }}
            />
            <MenuBarExtra.Item
              title="Stop Timer"
              subtitle={(() => {
                if (!activeTimer.start_time) return undefined;
                const [h, m] = activeTimer.start_time.split(":").map(Number);
                const start = new Date();
                start.setHours(h, m, 0, 0);
                return start > new Date()
                  ? `Starts at ${activeTimer.start_time}`
                  : `Started at ${activeTimer.start_time}`;
              })()}
              icon={Icon.Stop}
              onAction={handleStopTimer}
            />
            <MenuBarExtra.Item
              title="Cancel Timer"
              icon={{ source: Icon.Trash, tintColor: Color.Red }}
              onAction={handleCancelTimer}
            />
          </>
        ) : (
          <MenuBarExtra.Item
            title="Start Timer"
            icon={Icon.Play}
            onAction={async () => {
              await launchCommand({
                name: "timer",
                type: LaunchType.UserInitiated,
              });
            }}
          />
        )}
      </MenuBarExtra.Section>

      <MenuBarExtra.Section title="Time Entries">
        <MenuBarExtra.Item
          title="Add Time Entry"
          icon={Icon.Plus}
          onAction={async () => {
            await launchCommand({
              name: "time-entry",
              type: LaunchType.UserInitiated,
            });
          }}
        />
        <MenuBarExtra.Item
          title="View Today's Entries"
          icon={Icon.List}
          onAction={async () => {
            await launchCommand({
              name: "time-entries",
              type: LaunchType.UserInitiated,
            });
          }}
        />
      </MenuBarExtra.Section>

      <MenuBarExtra.Section title="Recent Entries">
        {(timeEntries ?? []).length === 0 && (
          <MenuBarExtra.Item
            title={timeEntries ? "No entries yet" : "Loading…"}
          />
        )}
        {(timeEntries ?? []).slice(-3).reverse().map(timeEntryItem)}
        {(timeEntries ?? []).length > 3 && (
          <MenuBarExtra.Submenu title="More Entries" icon={Icon.ChevronDown}>
            {(timeEntries ?? []).slice(0, -3).reverse().map(timeEntryItem)}
          </MenuBarExtra.Submenu>
        )}
      </MenuBarExtra.Section>

      <MenuBarExtra.Section title="Profile">
        <MenuBarExtra.Item
          title="Overtime"
          subtitle={overview?.overtime || "00:00"}
          icon={Icon.Calculator}
          onAction={async () => {
            await launchCommand({
              name: "profile",
              type: LaunchType.UserInitiated,
            });
          }}
        />
        <MenuBarExtra.Item
          title="Vacation"
          subtitle={
            overview
              ? `${overview.vacation.remaining_days} of ${overview.vacation.redeemed_days + overview.vacation.remaining_days} available, ${overview.vacation.redeemed_days} taken`
              : undefined
          }
          icon={Icon.Calendar}
          onAction={async () => {
            await launchCommand({
              name: "profile",
              type: LaunchType.UserInitiated,
            });
          }}
        />
      </MenuBarExtra.Section>

      <MenuBarExtra.Section title="Today's Absences">
        {todaysAbsences.length === 0 && (
          <MenuBarExtra.Item title={absences ? "No absences" : "Loading…"} />
        )}
        {todaysAbsences.map((absence) => (
          <MenuBarExtra.Item
            key={absence.id}
            title={absence.absence_type.name}
            icon={absenceMenuIcon(absence)}
            onAction={async () => {
              await launchCommand({
                name: "absences",
                type: LaunchType.UserInitiated,
              });
            }}
          />
        ))}
      </MenuBarExtra.Section>

      <MenuBarExtra.Section title="Website">
        <MenuBarExtra.Item
          title="Open Hakuna"
          icon={Icon.Globe}
          onAction={async () => {
            await open("https://app.hakuna.ch");
          }}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
