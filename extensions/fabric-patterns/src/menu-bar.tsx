import { Icon, launchCommand, LaunchType, MenuBarExtra } from "@raycast/api";
import { runningRuns } from "../lib/background";
import { RUNS_DIR } from "./background";
import type { RunsContext } from "./background-runs";

/** "3 min", "1 h 5 min": how long a run has been going. */
function elapsed(startedAt: string, now = Date.now()): string {
  const mins = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 60_000));
  return mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h ${mins % 60} min`;
}

/** Opens Show Background Runs; `context` selects a run, or asks to stop one (it confirms there, ISC-37). */
const openRuns = (context?: RunsContext) =>
  launchCommand({ name: "background-runs", type: LaunchType.UserInitiated, ...(context ? { context } : {}) });

/**
 * Fabric Runs (ISC-123): in the menu bar only while a background run is running, so an idle day
 * shows nothing. Reads the run records only; it never starts fabric and never copies anything.
 */
export default function Command() {
  const running = runningRuns(RUNS_DIR);
  if (!running.length) return null;
  return (
    <MenuBarExtra icon={Icon.CircleProgress} title={String(running.length)} tooltip="Fabric runs in the background">
      <MenuBarExtra.Section title="Running">
        {running.map((r) => (
          <MenuBarExtra.Item
            key={r.id}
            title={r.pattern}
            subtitle={`${r.inputLabel} · ${elapsed(r.startedAt)}`}
            onAction={() => openRuns({ select: r.id })}
          />
        ))}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        {running.map((r) => (
          <MenuBarExtra.Item
            key={`stop-${r.id}`}
            title={`Stop ${r.pattern}…`}
            icon={Icon.Stop}
            onAction={() => openRuns({ askStop: r.id })}
          />
        ))}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Show Background Runs" icon={Icon.List} onAction={() => openRuns()} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
