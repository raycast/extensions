import { MenuBarExtra, Icon, launchCommand, showHUD, LaunchType, getPreferenceValues } from "@raycast/api";
import dayjs from "dayjs";
import duration from "dayjs/plugin/duration";
import { useEffect, useRef } from "react";

import { liteModeSync, isLiteModeSyncDue, type TimeEntry } from "@/api";
import { get } from "@/api/togglClient";
import { cacheHelper } from "@/helpers/cache-helper";
import { sleep } from "@/helpers/common";
import { formatSeconds } from "@/helpers/formatSeconds";
import { liteMode } from "@/helpers/preferences";
import { useCurrentTime } from "@/hooks/useCurrentTime";
import { useProcessedTimeEntries } from "@/hooks/useProcessedTimeEntries";
import { useTimeEntryActions } from "@/hooks/useTimeEntryActions";
import { useTotalDurationToday } from "@/hooks/useTotalDurationToday";

dayjs.extend(duration);

export default function Command() {
  const {
    isLoading,
    revalidateRunningTimeEntry,
    revalidateTimeEntries,
    runningTimeEntry,
    timeEntries,
    timeEntriesWithUniqueProjectAndDescription,
  } = useProcessedTimeEntries();

  const totalDurationToday = useTotalDurationToday(timeEntries, runningTimeEntry);
  const totalDurationTodayCurrProj = useTotalDurationToday(
    timeEntries.filter((entry) => entry && entry.project_id === runningTimeEntry?.project_id),
    runningTimeEntry,
  );
  const { resumeTimeEntry, stopRunningTimeEntry } = useTimeEntryActions(
    revalidateRunningTimeEntry,
    revalidateTimeEntries,
  );
  // The menu bar reads exclusively from cache (no API calls) so the 30s interval is safe.
  // Sync periodically to keep the cache populated:
  //   LDM: hourly (via liteModeSync — 3 requests)
  //   Normal: every 3 minutes (running entry only — 1 request)
  const syncingRef = useRef(false);
  useEffect(() => {
    if (syncingRef.current) return;
    if (liteMode) {
      if (!isLiteModeSyncDue()) return;
      syncingRef.current = true;
      liteModeSync()
        .then(() => {
          revalidateRunningTimeEntry();
          revalidateTimeEntries();
        })
        .catch(() => {})
        .finally(() => {
          syncingRef.current = false;
        });
    } else {
      // Normal mode: lightweight sync — just fetch the running entry every 3 minutes
      const lastSync = cacheHelper.getRaw<number>("lastMenuBarSync");
      if (lastSync && Date.now() - lastSync < 180_000) return;
      syncingRef.current = true;
      get<TimeEntry | null>("/me/time_entries/current")
        .then((entry) => {
          if (entry) cacheHelper.set("runningTimeEntry", { ...entry, tags: entry.tags ?? [] });
          else cacheHelper.remove("runningTimeEntry");
          cacheHelper.set("lastMenuBarSync", Date.now());
          revalidateRunningTimeEntry();
        })
        .catch(() => {})
        .finally(() => {
          syncingRef.current = false;
        });
    }
  }, [revalidateRunningTimeEntry, revalidateTimeEntries]);

  const { currentTime } = useCurrentTime();
  const runningEntry = runningTimeEntry;

  const currentDuration = runningEntry
    ? dayjs.duration(Math.max(0, dayjs(currentTime).diff(runningEntry.start)))
    : undefined;
  const currentDurationHhMmSs = currentDuration?.format("HH:mm:ss") || "";
  const currentDurationHhMm = currentDuration?.format("HH:mm") || "";

  const preferences = getPreferenceValues<Preferences.MenuBar>();

  let menuBarTitle = "";

  if (runningEntry) {
    const menuBarElements = [];
    if (preferences.showTitleInMenuBar) {
      menuBarElements.push(runningEntry.description);
    }

    if (preferences.showTimeInMenuBar) {
      menuBarElements.push(currentDurationHhMm);
    }

    if (preferences.showProjectInMenuBar) {
      menuBarElements.push(runningEntry.project_name);
    }

    if (preferences.showClientInMenuBar) {
      menuBarElements.push(runningEntry.client_name);
    }

    menuBarTitle = menuBarElements.join(" | ");
  }

  return (
    <MenuBarExtra
      icon={{ source: Icon.Circle, tintColor: runningEntry?.project_color }}
      isLoading={isLoading}
      title={menuBarTitle}
      tooltip={
        runningEntry
          ? currentDurationHhMm +
            " | " +
            (runningEntry.project_name ? runningEntry.project_name + " | " : "") +
            (runningEntry.client_name ?? "")
          : "No time entries"
      }
    >
      {runningEntry && (
        <MenuBarExtra.Section title="Running time entry">
          <MenuBarExtra.Item
            icon={{ source: Icon.Circle, tintColor: runningEntry?.project_color }}
            onAction={async () => {
              await stopRunningTimeEntry(runningEntry);
              // Raycast menubar doesn't update instantly without this workaround
              await sleep(250);
            }}
            title={runningEntry.description || ""}
            subtitle={
              currentDurationHhMmSs +
              " | " +
              (runningEntry.project_name ? runningEntry.project_name + " | " : "") +
              (runningEntry.client_name ?? "")
            }
          />
        </MenuBarExtra.Section>
      )}

      <MenuBarExtra.Section title="Actions">
        <MenuBarExtra.Item
          title="Start/Stop Time Entry"
          icon={"command-icon.png"}
          onAction={async () => {
            try {
              await launchCommand({ name: "index", type: LaunchType.UserInitiated });
            } catch (error) {
              await showHUD(
                String(error).includes("No enabled command")
                  ? "Enable Start/Stop Time Entry in Raycast Settings and run it once"
                  : "Could not open Start/Stop Time Entry",
              );
            }
          }}
        />
      </MenuBarExtra.Section>

      <MenuBarExtra.Section title="Recent time entries">
        {timeEntriesWithUniqueProjectAndDescription.map((timeEntry) => (
          <MenuBarExtra.Item
            key={timeEntry.id}
            title={timeEntry.description || "No description"}
            subtitle={(timeEntry.client_name ? timeEntry.client_name + " | " : "") + (timeEntry.project_name ?? "")}
            icon={{ source: Icon.Circle, tintColor: timeEntry.project_color }}
            onAction={async () => {
              await resumeTimeEntry(timeEntry);
              // Raycast menubar doesn't update instantly without this workaround
              await sleep(250);
            }}
          />
        ))}
      </MenuBarExtra.Section>

      <MenuBarExtra.Section title="Today">
        {runningEntry?.project_id ? (
          <MenuBarExtra.Item
            icon={{ source: Icon.Circle, tintColor: runningEntry?.project_color }}
            title={runningEntry?.project_name || "No Project"}
            subtitle={isLoading ? "Loading" : formatSeconds(totalDurationTodayCurrProj)}
          />
        ) : null}
        <MenuBarExtra.Item
          title="Total"
          subtitle={isLoading ? "Loading" : formatSeconds(totalDurationToday)}
          icon={{ source: Icon.Clock }}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
