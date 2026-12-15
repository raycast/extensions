import { useMemo } from "react";
import { Color, Icon, type Image, LaunchType, MenuBarExtra, launchCommand } from "@raycast/api";
import { getProgressIcon, showFailureToast, useCachedPromise } from "@raycast/utils";
import { usePoll } from "./lib/live";
import { listJobsBrief, type Job } from "./lib/slurm";
import { useActiveHosts, useSlurmUsers } from "./lib/session";
import { fetchPerCluster } from "./lib/multi";
import { openMasterInTerminal } from "./lib/ssh";
import { countByState, formatMenuTitle } from "./lib/jobs";
import { cleanReason, formatDuration, formatSlurmClock, parseSlurmDurationSeconds } from "./lib/format";

export default function MenuBar() {
  const { hosts, isLoading: hostsLoading } = useActiveHosts();
  const { users, isLoading: usersLoading } = useSlurmUsers(hosts);

  const usersKey = useMemo(() => JSON.stringify(hosts.map((h) => [h, users[h] ?? ""])), [hosts, users]);
  const ready = hosts.length > 0 && hosts.every((h) => !!users[h]);

  const {
    data: results,
    isLoading: jobsLoading,
    revalidate,
  } = useCachedPromise(
    async (key: string) => {
      const pairs = JSON.parse(key) as Array<[string, string]>;
      const list = pairs.map(([h]) => h).filter(Boolean);
      return fetchPerCluster<Job[]>(list, (h) => listJobsBrief(h, users[h] ?? ""));
    },
    [usersKey],
    { execute: ready, keepPreviousData: true },
  );

  // Only ticks while the dropdown is open (Raycast suspends the menu-bar process
  // otherwise). Background refresh of the title/color is driven by the manifest
  // `interval`, which Raycast caps at a 1-minute minimum.
  usePoll(revalidate, 20_000, ready);

  const clusters = results ?? [];
  const allJobs = clusters.flatMap((r) => (r.ok ? r.data : []));
  const counts = countByState(allJobs);
  const title = formatMenuTitle(counts);
  const anyError = clusters.some((r) => !r.ok);
  const tint = pickTint(counts, anyError);
  const hostsLabel = hosts.length > 0 ? hosts.join(", ") : "no cluster";
  const isLoading = hostsLoading || usersLoading || jobsLoading;

  if (!hostsLoading && hosts.length === 0) {
    return (
      <MenuBarExtra
        icon={{ source: Icon.Plug, tintColor: Color.SecondaryText }}
        title="Slurm"
        tooltip="No active clusters"
      >
        <MenuBarExtra.Item
          title="Select Clusters…"
          icon={Icon.Plug}
          onAction={() => launchCommand({ name: "select-cluster", type: LaunchType.UserInitiated })}
        />
      </MenuBarExtra>
    );
  }

  return (
    <MenuBarExtra
      icon={{ source: Icon.CircleFilled, tintColor: tint }}
      title={title}
      tooltip={hostsLabel}
      isLoading={isLoading}
    >
      {clusters.map((r) => (
        <MenuBarExtra.Section
          key={r.host}
          title={r.ok ? `${r.host} · ${formatMenuTitle(countByState(r.data))}` : r.host}
        >
          {r.ok ? (
            <>
              {renderJobs(r.data, "RUNNING", Color.Green)}
              {renderJobs(r.data, "PENDING", Color.Yellow)}
              {renderJobs(r.data, "COMPLETING", Color.Blue)}
            </>
          ) : (
            <MenuBarExtra.Item
              title={r.error.kind === "auth" ? "Reauthenticate…" : "Unreachable — Open Terminal"}
              tooltip={[r.error.title, r.error.hint ?? r.error.message].join("\n")}
              icon={
                r.error.kind === "auth"
                  ? { source: Icon.Key, tintColor: Color.Yellow }
                  : { source: Icon.ExclamationMark, tintColor: Color.Red }
              }
              onAction={async () => {
                try {
                  await openMasterInTerminal(r.host);
                  revalidate();
                } catch (err) {
                  await showFailureToast(err instanceof Error ? err.message : String(err), {
                    title: `Couldn't open Terminal for ${r.host}`,
                  });
                }
              }}
            />
          )}
        </MenuBarExtra.Section>
      ))}

      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="My Jobs"
          icon={Icon.List}
          onAction={() => launchCommand({ name: "manage-jobs", type: LaunchType.UserInitiated })}
        />
        <MenuBarExtra.Item
          title="Clusters…"
          icon={Icon.Repeat}
          onAction={() => launchCommand({ name: "select-cluster", type: LaunchType.UserInitiated })}
        />
        <MenuBarExtra.Item title="Refresh" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}

const PER_STATE = 5;

// One line per job — name, then the one fact that matters for its state (why a
// pending job waits, how far a running one is) — tinted dot instead of a
// "Running (3)" header row. The id lives in the tooltip.
function renderJobs(jobs: Job[], state: string, tint: Color) {
  const all = jobs.filter((j) => j.state === state);
  if (all.length === 0) return null;
  const open = () => launchCommand({ name: "manage-jobs", type: LaunchType.UserInitiated });
  return (
    <>
      {all.slice(0, PER_STATE).map((j) => (
        <MenuBarExtra.Item
          key={j.jobId}
          title={j.name}
          subtitle={menuSubtitle(j)}
          tooltip={`${j.jobId} · ${j.partition}${j.state === "RUNNING" ? ` · ran ${formatSlurmClock(j.elapsed)} of ${formatSlurmClock(j.timeLimit)}` : ""}`}
          icon={menuIcon(j, tint)}
          onAction={open}
        />
      ))}
      {all.length > PER_STATE ? (
        <MenuBarExtra.Item title={`+${all.length - PER_STATE} more`} icon={Icon.Ellipsis} onAction={open} />
      ) : null}
    </>
  );
}

// Running: a ring filling towards the time limit, time left as the subtitle.
function menuIcon(j: Job, tint: Color): Image.ImageLike {
  if (j.state !== "RUNNING") return { source: Icon.CircleFilled, tintColor: tint };
  const el = parseSlurmDurationSeconds(j.elapsed);
  const lim = parseSlurmDurationSeconds(j.timeLimit);
  const frac = el != null && lim ? Math.min(1, el / lim) : 0;
  return getProgressIcon(frac, frac >= 0.9 ? Color.Red : tint);
}

function menuSubtitle(j: Job): string {
  if (j.state === "PENDING") return cleanReason(j.reasonOrNodeList) || `limit ${formatSlurmClock(j.timeLimit)}`;
  const el = parseSlurmDurationSeconds(j.elapsed);
  const lim = parseSlurmDurationSeconds(j.timeLimit);
  return el != null && lim ? `${formatDuration(Math.max(0, lim - el))} left` : formatSlurmClock(j.elapsed);
}

function pickTint(counts: Record<string, number>, hasError: boolean): Color {
  if (hasError) return Color.Red;
  if (counts.FAILED || counts.TIMEOUT) return Color.Red;
  if (counts.RUNNING) return Color.Green;
  if (counts.PENDING) return Color.Yellow;
  return Color.SecondaryText;
}
