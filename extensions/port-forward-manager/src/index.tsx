import { useCallback, useEffect, useState, type ReactElement } from "react";
import {
  Icon,
  MenuBarExtra,
  LaunchType,
  launchCommand,
  showHUD,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { loadTunnels, updateTunnels } from "./store";
import {
  MAX_RECONNECT_ATTEMPTS,
  ensureRunning,
  startManager,
  stopTunnel,
} from "./ssh";
import {
  decideToggle,
  startAllVerdict,
  tunnelDisplayTitles,
  type ToggleDecision,
} from "./lib/ui-decisions";
import type { TunnelConfig, TunnelStatus } from "./types";

function statusOf(
  t: TunnelConfig,
  status: TunnelStatus | undefined,
  attempts: number,
): { icon: Icon; label: string } {
  switch (status) {
    case "running":
      return { icon: Icon.CheckCircle, label: "running" };
    case "connecting":
      return {
        icon: Icon.CircleProgress,
        label:
          attempts === 0
            ? "connecting"
            : `reconnecting (${attempts}/${MAX_RECONNECT_ATTEMPTS})`,
      };
    case "failed":
      return {
        icon: Icon.XMarkCircle,
        label: `failed (${attempts}/${MAX_RECONNECT_ATTEMPTS})`,
      };
    default:
      return { icon: Icon.Circle, label: "stopped" };
  }
}

function tunnelSubtitle(t: TunnelConfig): string {
  const localCount = t.ports.filter((p) => p.direction === "L").length;
  const remoteCount = t.ports.length - localCount;
  if (t.ports.length > 2 || (localCount > 0 && remoteCount > 0)) {
    const counts = [
      localCount > 0 ? `${localCount} -L` : null,
      remoteCount > 0 ? `${remoteCount} -R` : null,
    ].filter(Boolean);
    return `${t.host} · ${counts.join(" · ")}`;
  }
  return `${t.host} · ${t.ports
    .map((p) =>
      p.direction === "L"
        ? `-L ${p.local}:localhost:${p.remote}`
        : `-R ${p.remote}:localhost:${p.local}`,
    )
    .join(" · ")}`;
}

export default function Command() {
  const [tunnels, setTunnels] = useState<TunnelConfig[]>([]);
  const [statuses, setStatuses] = useState<Record<string, TunnelStatus>>({});
  const [attempts, setAttempts] = useState<Record<string, number>>({});
  // #17: runtime error reasons + spawn timestamps ride the event channel —
  // persisted t.lastError is the fallback for errors recorded by an earlier
  // process (the give-up path writes it to storage).
  const [lastErrors, setLastErrors] = useState<Record<string, string>>({});
  const [runningSince, setRunningSince] = useState<Record<string, number>>({});
  const [loadFailed, setLoadFailed] = useState(false);
  // MenuBarExtra.isLoading until the initial load + startManager settle —
  // an empty menu must not flash "No tunnels yet" or let actions run
  // against a list that has not been read yet.
  const [initialLoading, setInitialLoading] = useState(true);

  // Greptile r3: shared async-read hook instead of a hand-rolled
  // useState+useEffect load (data-hooks rule). `loaded` resolves to the
  // TunnelConfig[] | null contract — null = corrupt storage, NOT empty.
  const { data: loaded } = usePromise(loadTunnels);

  const refresh = useCallback(async () => {
    const ts = await loadTunnels();
    if (ts === null) {
      // #3: keep null distinguished — flag the error, keep the last good list.
      setLoadFailed(true);
      return;
    }
    setLoadFailed(false);
    setTunnels(ts);
  }, []);

  // On data arrival: the #3 null branch and startManager wiring live here —
  // identical semantics to the old mount-load effect (setTunnels before
  // startManager; isLoading stays true until this settles).
  useEffect(() => {
    if (loaded === undefined) return; // still loading
    if (loaded === null) {
      // #3: a corrupt read must NEVER reach startManager as [] — loop-2 would
      // killTree every live tunnel as an "orphan". Flag error state instead;
      // startManager is never called.
      setLoadFailed(true);
      setInitialLoading(false);
      return;
    }
    setTunnels(loaded);
    startManager(loaded, (event) => {
      setStatuses((prev) => ({ ...prev, [event.id]: event.status }));
      setAttempts((prev) => ({ ...prev, [event.id]: event.attempts }));
      if (event.error !== undefined) {
        setLastErrors((prev) => ({ ...prev, [event.id]: event.error! }));
      }
      if (event.status === "running") {
        // A recovered tunnel no longer carries a last error — clear the
        // runtime record so the tooltip stops showing the stale reason
        // (the persisted lastError is cleared by the attempts:0 write).
        setLastErrors((prev) => {
          const next = { ...prev };
          delete next[event.id];
          return next;
        });
      }
      setRunningSince((prev) => {
        const next = { ...prev };
        if (event.status === "running" && event.since !== undefined) {
          next[event.id] = event.since;
        } else {
          // non-running status, or running without a since → no stale timestamp
          delete next[event.id];
        }
        return next;
      });
    });
    setInitialLoading(false); // initial load + startManager settled
  }, [loaded]);

  async function toggle(t: TunnelConfig) {
    // #4 routed: merge-on-write — decideToggle runs inside the updateTunnels
    // mutator against the fresh BASE read, so the toggle patches exactly the
    // stored item and a concurrent writer in the gap survives (never a
    // fresh-read → whole-array saveTunnels clobber).
    const box: { d?: ToggleDecision } = {};
    const ok = await updateTunnels((all) => {
      box.d = decideToggle(all, t.id);
      return box.d.all;
    });
    const d = box.d; // ok guarantees the mutator ran → box.d is set
    if (!ok || !d) {
      await showHUD("Cannot read tunnel config — storage corrupted");
      return; // F-RR4: không save [] đè config
    }
    switch (d.kind) {
      case "missing":
        // #11: the row is stale — the tunnel was deleted elsewhere. NEVER
        // spawn from the stale row object (the old `?? t` ghost-tunneled
        // ≤30s, including any -R exposure). Bail + refresh the list.
        await showHUD("Tunnel no longer exists");
        break;
      case "corrupt":
        // Persisting enabled:true on a placeholder is silently suppressed by
        // every spawn guard — an "Enabled" lie that reverts on refresh.
        await showHUD(
          `Fix "${d.name}" config first — stored config is corrupted`,
        );
        break;
      case "enable":
        ensureRunning(d.tunnel);
        await showHUD(`Enabled tunnel "${d.tunnel.name}"`);
        break;
      case "disable":
        stopTunnel(d.tunnel.id);
        await showHUD(`Disabled tunnel "${d.tunnel.name}"`);
        break;
    }
    await refresh();
  }

  const openSetup = (tunnelId?: string) => {
    // launchCommand can reject (setup command failed to launch) — catch and
    // surface it; an uncaught rejection would fail silently for the user.
    void launchCommand({
      name: "setup",
      type: LaunchType.UserInitiated,
      context: tunnelId ? { tunnelId } : {},
    }).catch(() => showHUD("Could not open the setup form"));
  };

  const runningCount = tunnels.filter(
    (t) => t.enabled && statuses[t.id] === "running",
  ).length;
  const enabledCount = tunnels.filter((t) => t.enabled).length;

  // The "Tunnels" Section's children are built as a flat array of real
  // elements only — no `{cond && <Item/>}` placeholders (false/null) and no
  // per-row Fragments reach the reconciler. The previous shape put two `false`
  // placeholders ahead of the first per-tunnel Fragment, and the first tunnel
  // pair rendered ~30px indented on real macOS menus (native layout bug,
  // container-level, first-position only). Flattening is also the simplest
  // honest shape: children order === menu row order.
  // Greptile r2: guaranteed-unique display title per tunnel (name →
  // +host → +local bind ports → +id-sorted ordinal), the SAME title on
  // the status row AND the Edit item — identical titles impossible at
  // every level. Unique names keep their current titles verbatim.
  const displayTitles = tunnelDisplayTitles(tunnels);
  const tunnelItems: ReactElement[] = [];
  if (loadFailed) {
    tunnelItems.push(
      <MenuBarExtra.Item
        key="load-failed"
        icon={Icon.ExclamationMark}
        title="Cannot read tunnel config"
        subtitle="Storage corrupted — tunnels left untouched"
      />,
    );
  } else if (tunnels.length === 0) {
    tunnelItems.push(
      <MenuBarExtra.Item
        key="empty"
        title="No tunnels yet"
        subtitle="Select Add Tunnel below"
      />,
    );
  }
  for (const t of tunnels) {
    const status = statuses[t.id];
    const attempt = attempts[t.id] ?? t.attempts;
    const s = statusOf(t, status, attempt);
    // #17: surface the last failure reason (runtime event wins over the
    // persisted record) + "up since" for running tunnels.
    const err = lastErrors[t.id] ?? t.lastError;
    const tip = [
      t.enabled
        ? `Click to disable tunnel ${t.name}`
        : `Click to enable tunnel ${t.name}`,
      status === "running" && runningSince[t.id]
        ? `up since ${new Date(runningSince[t.id]).toLocaleTimeString()}`
        : null,
      err ? `last error: ${err}` : null,
    ]
      .filter(Boolean)
      .join(" — ");
    const title = displayTitles.get(t.id) ?? t.name;
    tunnelItems.push(
      <MenuBarExtra.Item
        key={t.id}
        icon={s.icon}
        title={title}
        subtitle={`${tunnelSubtitle(t)} · ${s.label}`}
        tooltip={tip}
        onAction={() => void toggle(t)}
      />,
      <MenuBarExtra.Item
        key={`edit-${t.id}`}
        icon={Icon.Pencil}
        title={`Edit "${title}"…`}
        tooltip={`Edit tunnel ${t.name} (host, port, key…)`}
        onAction={() => openSetup(t.id)}
      />,
    );
  }

  return (
    <MenuBarExtra
      icon={Icon.Plug}
      isLoading={initialLoading}
      tooltip={`SSH Port Forward — ${runningCount}/${enabledCount} tunnel${enabledCount === 1 ? "" : "s"} running`}
      title={enabledCount > 0 ? `${runningCount}/${enabledCount}` : undefined}
    >
      <MenuBarExtra.Section title="Tunnels">{tunnelItems}</MenuBarExtra.Section>

      <MenuBarExtra.Section title="Actions">
        <MenuBarExtra.Item
          icon={Icon.Plus}
          title="Add Tunnel…"
          onAction={() => openSetup()}
        />
        <MenuBarExtra.Item
          icon={Icon.ArrowClockwise}
          title="Refresh"
          onAction={() => void refresh()}
        />
        <MenuBarExtra.Item
          icon={Icon.Rocket}
          title="Start All Enabled"
          onAction={() => {
            void (async () => {
              // F-RR2: fresh-load + clamp attempts — không bypass cap-10 bằng
              // state cũ (the clamp lives inside startAllVerdict so the verdict
              // matches exactly what ensureRunning will do). Read-only: no
              // persisted write here, so no updateTunnels needed.
              const fresh = await loadTunnels();
              if (fresh === null) {
                await showHUD("Cannot read tunnel config — storage corrupted");
                return;
              }
              const now = Date.now();
              // "spawned" counts spawn-verdicts PASSED to ensureRunning —
              // adopt/keep inside it is a no-op for an already-live ssh, so
              // "N started" can overstate by tunnels already up (bounded,
              // pre-existing shape — the tunnel IS running).
              let spawned = 0;
              let waiting = 0;
              let minWaitMs = Infinity;
              for (const t of fresh) {
                if (!t.enabled) continue;
                const v = startAllVerdict(t, now, MAX_RECONNECT_ATTEMPTS);
                if (v.kind === "spawn") {
                  spawned++;
                  ensureRunning(v.tunnel);
                } else if (v.kind === "wait") {
                  // Inside the persisted backoff window — ensureRunning would
                  // be a SILENT no-op; count it so the HUD stays honest (the
                  // ~30s relaunch spawns it once the deadline passes).
                  waiting++;
                  minWaitMs = Math.min(minWaitMs, v.retryAt - now);
                }
              }
              const parts: string[] = [];
              if (spawned > 0) parts.push(`${spawned} started`);
              if (waiting > 0) {
                parts.push(
                  `${waiting} retrying in ${Math.max(1, Math.ceil(minWaitMs / 1000))}s`,
                );
              }
              await showHUD(
                parts.length
                  ? `Tunnels: ${parts.join(" · ")}`
                  : "No enabled tunnels",
              );
              await refresh();
            })();
          }}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
