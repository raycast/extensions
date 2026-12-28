import { Action, ActionPanel, Alert, Color, Icon, List, Toast, confirmAlert, showToast } from "@raycast/api";
import { useState } from "react";
import { MintCLIVersion, openMint, runMintSurface } from "./mint-cli";
import {
  DiskRow,
  FolderMode,
  MEMORY_THRESHOLDS,
  clockText,
  diskRequest,
  folderMode,
  folderRequest,
  folderTimes,
  memoryRequest,
  scopeText,
} from "./mint-care";
import { AutoCareJSON } from "./mint-model";
import { PlanWall, usePlanWall } from "./plan-wall";

// Auto Care's switches, beside the numbers they act on (2026-11-12, Yukun approved the redesign: the Auto Care
// command merges into Mac Status). The same requests and the same questions the Auto Care command asked: a plan
// that removes files, quits apps or moves files asks in Raycast first; Optimizable changes no file's contents.

/** The idle and power rule every disk and folder plan waits for (DiskAutoCare.machineIsReady). */
export const WHEN = "every hour, once your Mac has been idle for 10 minutes and is plugged in";

export type CareWrite = (title: string, request: Parameters<typeof runMintSurface>[1]) => Promise<boolean>;

/**
 * One write, then Mint's own answer read again (`reread`): a row says what Mint saved, never what was asked.
 * True once Mint saved it. A turn-on Mint refuses for the plan opens the plan wall instead of an error.
 */
export function useCareWrite(cli: string, reread: () => unknown): { write: CareWrite; busy: boolean } {
  const [busy, setBusy] = useState(false);
  const wall = usePlanWall(cli);
  async function write(title: string, request: Parameters<typeof runMintSurface>[1]): Promise<boolean> {
    setBusy(true);
    const toast = await showToast({ style: Toast.Style.Animated, title });
    try {
      await runMintSurface(cli, request, 60_000);
      await reread();
      toast.style = Toast.Style.Success;
      toast.title = "Saved in Mint";
      return true;
    } catch (error) {
      if ((request as { enabled?: boolean }).enabled !== false && (await wall.refused(undefined, "autocare"))) {
        await toast.hide();
        return false;
      }
      toast.style = Toast.Style.Failure;
      toast.title = "Mint did not change Auto Care";
      toast.message = error instanceof Error ? error.message : String(error);
      toast.primaryAction = { title: "Open Mint", onAction: () => openMint() };
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { write, busy };
}

const SHORTCUT = { modifiers: ["cmd", "shift"] as ["cmd", "shift"], key: "a" as const };

/**
 * ⌘⇧A where the plan has no Auto Care (`automationAllowed: false`): the plan page, as a refused turn-on reaches it
 * (2026-11-13, "Every paid path reaches the plan page"). The detail pane says "Turn it on · ⌘⇧A" on every row, so the
 * key always answers.
 */
export function LockedCareAction({ cli, version }: { cli: string; version?: MintCLIVersion }) {
  return (
    <Action.Push
      title="Turn on Auto Care"
      icon={Icon.Lock}
      shortcut={SHORTCUT}
      target={<PlanWall cli={cli} version={version} />}
    />
  );
}

/** A row's Auto Care state as a tag: green when on, quiet when off. */
export function careTag(value: string, on: boolean): List.Item.Accessory {
  return { tag: { value, color: on ? Color.Green : Color.SecondaryText } };
}

/** A disk bucket's ⌘⇧A: on or off. Safe to clean removes files, so turning it on asks first. */
export function DiskCareToggle({ row, write, locked }: { row: DiskRow; write: CareWrite; locked: boolean }) {
  if (locked) return null;
  if (row.on) {
    return (
      <Action
        title="Turn off Auto Care"
        icon={Icon.XMarkCircle}
        shortcut={SHORTCUT}
        onAction={() => write(`Turning off ${row.title}…`, diskRequest(row, false))}
      />
    );
  }
  return (
    <Action
      title="Turn on Auto Care"
      icon={Icon.CheckCircle}
      shortcut={SHORTCUT}
      onAction={async () => {
        if (row.bucket !== "optimizable") {
          const accepted = await confirmAlert({
            icon: Icon.Clock,
            title: `Turn on Auto Care for ${row.title}?`,
            message:
              row.bucket === "rebuildable"
                ? `Mint permanently deletes what Safe to clean holds (${row.savedScope ? scopeText(row.savedScope) : "All types"}), ${WHEN}.`
                : `Mint takes your files of the types you chose, ${WHEN}.`,
            primaryAction: { title: "Turn On", style: Alert.ActionStyle.Destructive },
          });
          if (!accepted) return;
        }
        await write(`Turning on ${row.title}…`, diskRequest(row, true));
      }}
    />
  );
}

/** Memory Auto Care's ⌘⇧A and its level (⌘T). Turning it on asks first: it quits apps. */
export function MemoryCareActions({ care, write }: { care: AutoCareJSON | undefined; write: CareWrite }) {
  if (care?.memory?.available !== true || care.automationAllowed === false) return null;
  const on = care.memory.enabled === true;
  const threshold = care.memory.threshold;
  return (
    <>
      <Action
        title={on ? "Turn off Auto Care" : "Turn on Auto Care"}
        icon={on ? Icon.XMarkCircle : Icon.CheckCircle}
        shortcut={SHORTCUT}
        onAction={async () => {
          if (!on) {
            const accepted = await confirmAlert({
              icon: Icon.MemoryChip,
              title: `Turn on Memory Auto Care at ${threshold ?? 92}%?`,
              message:
                "Helps your Mac stay responsive by quitting eligible apps above this limit, idle first. Protected apps and ongoing work stay open.",
              primaryAction: { title: "Turn On" },
            });
            if (!accepted) return;
          }
          await write(on ? "Turning off Memory…" : "Turning on Memory…", memoryRequest(care, { enabled: !on }));
        }}
      />
      <ActionPanel.Submenu title="Starts at…" icon={Icon.Gauge} shortcut={{ modifiers: ["cmd"], key: "t" }}>
        {MEMORY_THRESHOLDS.map((value) => (
          <Action
            key={value}
            title={`${value}%`}
            icon={value === threshold ? Icon.Checkmark : undefined}
            onAction={() => write(`Starts at ${value}%…`, memoryRequest(care, { threshold: value }))}
          />
        ))}
      </ActionPanel.Submenu>
    </>
  );
}

/**
 * A folder's Auto Care: ⌘⇧A turns it off, or on daily at its saved time; Daily at… and As Files Arrive choose.
 * Turning it on asks first: it moves files (Mint History puts them back).
 */
export function FolderCareActions({
  path,
  care,
  write,
}: {
  path: string;
  care: AutoCareJSON | undefined;
  write: CareWrite;
}) {
  if (!care || care.automationAllowed === false) return null;
  const name = path.split("/").filter(Boolean).pop() ?? path;
  const { mode, timeMinutes } = folderMode(path, care);
  async function set(next: FolderMode, minutes = timeMinutes) {
    if (next !== "manual") {
      const accepted = await confirmAlert({
        icon: Icon.Folder,
        title: `Organize ${name} automatically?`,
        message:
          next === "daily"
            ? `Organize runs once a day at the chosen time (${clockText(minutes)}). Mint History puts files back.`
            : "New files are filed after the folder goes quiet. Mint History puts files back.",
        primaryAction: { title: "Turn On" },
      });
      if (!accepted) return;
    }
    const label =
      next === "manual" ? "Turning off" : next === "daily" ? `Daily at ${clockText(minutes)}` : "As files arrive";
    await write(`${name}: ${label}…`, folderRequest(path, next, minutes));
  }
  return (
    <>
      <Action
        title={mode === "manual" ? "Turn on Auto Care" : "Turn off Auto Care"}
        icon={mode === "manual" ? Icon.CheckCircle : Icon.XMarkCircle}
        shortcut={SHORTCUT}
        onAction={() => set(mode === "manual" ? "daily" : "manual")}
      />
      <ActionPanel.Submenu title="Daily at…" icon={Icon.Clock}>
        {folderTimes(timeMinutes).map((minutes) => (
          <Action
            key={minutes}
            title={clockText(minutes)}
            icon={mode === "daily" && minutes === timeMinutes ? Icon.Checkmark : undefined}
            onAction={() => set("daily", minutes)}
          />
        ))}
      </ActionPanel.Submenu>
      {mode !== "onArrival" ? (
        <Action title="As Files Arrive" icon={Icon.Download} onAction={() => set("onArrival")} />
      ) : null}
    </>
  );
}
