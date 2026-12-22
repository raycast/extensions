import { environment, Icon, launchCommand, LaunchType, MenuBarExtra, showHUD } from "@raycast/api";
import { useEffect, useState } from "react";
import { usePromise } from "@raycast/utils";
import { loadCatalog } from "./lib/catalog.ts";
import { formatMinutesSeconds, formatSessionTimer, isSnoozed, remainingSnoozeSec } from "./lib/clock.ts";
import { artFromPreferences } from "./lib/defaults.ts";
import { formatFailureMessage, inspectSession, recoverSession, sendControl, startSession } from "./lib/ipc.ts";
import type { Plan, Preset } from "./lib/types.ts";
import { combineEffectiveRules, findMissingCategoryIds } from "./lib/validate.ts";
import { runWithHUD, confirmAllowPlan, drainLocalEventsSilently, getExtensionPrefs } from "./ui/raycast.ts";

export default function MenuBarFocusTimerCommand() {
  const { data, error, isLoading, revalidate } = usePromise(
    async () => {
      void drainLocalEventsSilently();
      const snapshot = inspectSession(environment.supportPath);
      const catalog = await loadCatalog(environment.supportPath);
      return { snapshot, catalog };
    },
    [],
    {
      onError: (error) => {
        void showHUD(error.message);
      },
    },
  );

  const snapshot = data?.snapshot;
  const catalog = data?.catalog;
  const now = Date.now();
  const state = snapshot?.active ? snapshot.state : null;

  const [, tick] = useState(0);
  const running = state?.phase === "running";
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => tick((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [running]);

  const openCommand = async (name: string) => {
    await runWithHUD(() => launchCommand({ name, type: LaunchType.UserInitiated }));
  };

  if (error) {
    return (
      <MenuBarExtra icon={Icon.ExclamationMark} tooltip={error.message} isLoading={isLoading}>
        <MenuBarExtra.Item title="Retry Loading Focus Session" icon={Icon.ArrowClockwise} onAction={revalidate} />
      </MenuBarExtra>
    );
  }

  if (!state) {
    const presets = catalog?.presets ?? [];
    const startPreset = async (preset: Preset) => {
      if (!catalog) return;
      const missing = findMissingCategoryIds(preset.config.categoryIds, catalog.categories);
      if (missing.length > 0) {
        await showHUD("Preset has deleted categories — edit it first");
        return;
      }
      const plan: Plan = {
        config: preset.config,
        effective: combineEffectiveRules(preset.config, catalog.categories),
        art: artFromPreferences(getExtensionPrefs(), preset.art),
      };
      if (!(await confirmAllowPlan(plan, "Start Focus Session"))) return;
      const outcome = await startSession(environment.supportPath, plan);
      if (outcome.status === "acked" && outcome.ack.ok) {
        await showHUD(`Focus started: ${outcome.ack.state.plan.config.goal}`);
      } else {
        await showHUD(
          outcome.status === "acked" && !outcome.ack.ok
            ? formatFailureMessage(outcome.ack.error)
            : "Could not start focus session",
        );
      }
      await revalidate();
    };

    return (
      <MenuBarExtra icon={Icon.Circle} tooltip="Deep Work Focus — Idle" isLoading={isLoading}>
        <MenuBarExtra.Item
          title="Start Focus Session..."
          icon={Icon.Play}
          onAction={() => openCommand("start-focus-session")}
        />
        {presets.length > 0 && (
          <MenuBarExtra.Section title="Quick Start Preset">
            {presets.map((preset) => (
              <MenuBarExtra.Item
                key={preset.id}
                title={preset.name}
                icon={preset.config.curtain ? Icon.Image : Icon.Clock}
                onAction={() => runWithHUD(() => startPreset(preset))}
              />
            ))}
          </MenuBarExtra.Section>
        )}
        <MenuBarExtra.Section>
          <MenuBarExtra.Item
            title="Manage Focus Categories"
            icon={Icon.Tag}
            onAction={() => openCommand("manage-focus-categories")}
          />
          <MenuBarExtra.Item
            title="Manage Presets"
            icon={Icon.Bookmark}
            onAction={() => openCommand("manage-presets")}
          />
          <MenuBarExtra.Item title="Manage Hooks" icon={Icon.Bolt} onAction={() => openCommand("manage-hooks")} />
        </MenuBarExtra.Section>
      </MenuBarExtra>
    );
  }

  const timerText = formatSessionTimer(state, now);
  const paused = state.phase === "paused";
  const snoozed = isSnoozed(state, now);
  const snoozeLeft = remainingSnoozeSec(state, now);
  const icon = paused ? Icon.Pause : state.curtainVisible ? Icon.Image : Icon.Clock;

  const runControl = async (op: { op: "pause" | "resume" | "complete" } | { op: "curtain"; enabled: boolean }) => {
    const outcome = await sendControl(environment.supportPath, state.id, op);
    if (outcome.status === "acked") {
      if (!outcome.ack.ok) {
        await showHUD(formatFailureMessage(outcome.ack.error));
      }
    } else {
      await showHUD("Daemon did not respond in time");
    }
    await drainLocalEventsSilently();
    await revalidate();
  };

  const handleRecover = async () => {
    const res = await recoverSession(environment.supportPath, state.id);
    await showHUD(res.ok ? "Focus daemon recovered" : res.message);
    await revalidate();
  };

  return (
    <MenuBarExtra
      icon={icon}
      title={timerText}
      tooltip={`Deep Work Focus — ${state.plan.config.goal}`}
      isLoading={isLoading}
    >
      <MenuBarExtra.Section title={state.plan.config.goal}>
        <MenuBarExtra.Item
          title={paused ? `Paused (${timerText})` : `Running (${timerText})`}
          icon={paused ? Icon.Pause : Icon.Clock}
        />
        <MenuBarExtra.Item title={`Blocked: ${state.blockedCount}`} icon={Icon.Shield} />
        {snoozed && (
          <MenuBarExtra.Item title={`Snoozed (${formatMinutesSeconds(snoozeLeft)} left)`} icon={Icon.Alarm} />
        )}
      </MenuBarExtra.Section>

      {snapshot?.needsRecovery && (
        <MenuBarExtra.Section title="Daemon Stale">
          <MenuBarExtra.Item
            title="Recover Daemon"
            icon={Icon.ArrowClockwise}
            onAction={() => runWithHUD(handleRecover)}
          />
        </MenuBarExtra.Section>
      )}

      {state.warnings.length > 0 && (
        <MenuBarExtra.Section title="Permission Warnings">
          {state.warnings.map((warning) => (
            <MenuBarExtra.Item key={warning} title={warning} icon={Icon.ExclamationMark} />
          ))}
        </MenuBarExtra.Section>
      )}

      <MenuBarExtra.Section title="Controls">
        <MenuBarExtra.Item
          title={paused ? "Resume Session" : "Pause Session"}
          icon={paused ? Icon.Play : Icon.Pause}
          onAction={() => runWithHUD(() => runControl({ op: paused ? "resume" : "pause" }))}
        />
        <MenuBarExtra.Item
          title="Complete Session"
          icon={Icon.CheckCircle}
          onAction={() => runWithHUD(() => runControl({ op: "complete" }))}
        />
        <MenuBarExtra.Item
          title={state.curtainVisible ? "Hide Art Curtain" : "Show Art Curtain"}
          icon={Icon.Image}
          onAction={() => runWithHUD(() => runControl({ op: "curtain", enabled: !state.curtainVisible }))}
        />
        <MenuBarExtra.Item
          title="Edit Current Session..."
          icon={Icon.Pencil}
          onAction={() => openCommand("start-focus-session")}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
