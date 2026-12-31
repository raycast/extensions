import { Action, ActionPanel, Detail, Grid, Icon, List, open, Keyboard } from "@raycast/api";
import { useCachedState, usePromise } from "@raycast/utils";
import { ReactNode, useEffect } from "react";
import {
  asDroppyError,
  DROPPY_WEBSITE,
  DroppyError,
  DroppyScope,
  DroppyScopeStatus,
  DroppyStatus,
  getStatus,
  missingScopes,
  openDroppy,
  openMCPDroplet,
} from "../lib/droppy";
import { useLiveRefresh } from "../lib/hooks";
import { DroppyIcon } from "../lib/theme";

type GateState =
  { phase: "checking" } | { phase: "ready" } | { phase: "problem"; error: DroppyError; missing: DroppyScopeStatus[] };

/** Problems the user fixes in Droppy while this view stays open: keep checking until they have. */
const SELF_HEALING = new Set(["mcp-off", "asking", "not-allowed", "scope-off", "busy", "locked"]);
const POLL_MS = 1500;

/**
 * Whether Droppy is installed, serving MCP, allows Raycast, and has the
 * permissions a command needs. A command that worked before opens at once
 * and is checked in the background, so a healthy setup never waits.
 */
export function useDroppyGate(scopes: DroppyScope[]) {
  const key = `droppy-gate:${[...scopes].sort().join(",")}`;
  const [wasReady, setWasReady] = useCachedState<boolean>(key, false);
  // Always a fresh status: a cached one could open a command whose permission was just turned off.
  const { data: status, error, isLoading, revalidate } = usePromise(getStatus, [], { onError: () => undefined });

  const state = gateState(status, error, scopes, wasReady);
  useEffect(() => {
    if (state.phase === "ready" && status) setWasReady(true);
    if (state.phase === "problem") setWasReady(false);
  }, [state.phase, status]);

  // Keep checking while the user fixes the problem in Droppy, one check at a time.
  const healing = state.phase === "problem" && SELF_HEALING.has(state.error.kind);
  useLiveRefresh(revalidate, POLL_MS, healing, isLoading);

  return { state, recheck: revalidate };
}

/** What the gate shows for the last status read, or the failure to read it. */
function gateState(
  status: DroppyStatus | undefined,
  error: unknown,
  scopes: DroppyScope[],
  wasReady: boolean,
): GateState {
  // The last read's outcome wins: a read that failed after an earlier success means Droppy stopped answering.
  if (error) return { phase: "problem", error: asDroppyError(error), missing: [] };
  if (status) {
    if (status.mcp !== "on") return { phase: "problem", error: new DroppyError("mcp-off", "MCP is off."), missing: [] };
    if (!status.approved) {
      return { phase: "problem", error: new DroppyError("asking", "Allow Raycast in Droppy."), missing: [] };
    }
    const missing = missingScopes(status, scopes);
    if (missing.length > 0) {
      return { phase: "problem", error: new DroppyError("scope-off", "Permissions are off."), missing };
    }
    return { phase: "ready" };
  }
  return wasReady ? { phase: "ready" } : { phase: "checking" };
}

type GateProps = {
  /** The permissions every part of the command needs. */
  scopes: DroppyScope[];
  /** The command's own top-level view, so loading never flips between view types. */
  kind?: "list" | "grid" | "detail";
  navigationTitle?: string;
  children: ReactNode;
};

export function DroppyGate({ scopes, kind = "list", navigationTitle, children }: GateProps) {
  const { state, recheck } = useDroppyGate(scopes);
  if (state.phase === "ready") return <>{children}</>;
  if (state.phase === "checking") {
    if (kind === "grid") return <Grid isLoading navigationTitle={navigationTitle} />;
    if (kind === "detail") return <Detail isLoading markdown="" navigationTitle={navigationTitle} />;
    return <List isLoading navigationTitle={navigationTitle} />;
  }
  return <SetupView kind={kind} error={state.error} missing={state.missing} onRecheck={recheck} />;
}

function setupCopy(error: DroppyError, missing: DroppyScopeStatus[]) {
  switch (error.kind) {
    case "not-installed":
      return {
        title: "Get Droppy for Your Mac",
        description: "Droppy turns the notch into a shelf for files, clipboard history, music, timers, and more.",
      };
    case "mcp-off":
      return {
        title: "Turn On Droppy's MCP Droplet",
        description:
          "Raycast talks to Droppy through its MCP droplet. Turn it on in Droppy, and this view continues by itself.",
      };
    case "asking":
    case "not-allowed":
      return {
        title: "Allow Raycast in Droppy",
        description:
          "Choose Allow when Droppy asks whether Raycast may use it. If you said no before, allow Raycast in Droppy's MCP droplet.",
      };
    case "scope-off": {
      const names = missing.map((scope) => `“${scope.title}”`).join(" and ");
      return {
        title: missing.length === 1 ? "One Switch to Go" : `${missing.length} Switches to Go`,
        description: `Turn on ${names} in Droppy's MCP droplet. This view continues as soon as you do.`,
      };
    }
    case "locked":
      return { title: "Your Mac Is Locked", description: "Droppy answers again once you unlock your Mac." };
    case "busy":
      return { title: "Droppy Is Busy", description: error.message };
    default:
      return { title: "Couldn't Reach Droppy", description: error.message };
  }
}

function SetupActions({ error, onRecheck }: { error: DroppyError; onRecheck: () => void }) {
  // Raycast binds Return and Command-Return to the first two actions, so
  // Check Again keeps its shortcut only where it comes third.
  const recheck = (slot: number) => (
    <Action
      title="Check Again"
      icon={Icon.ArrowClockwise}
      shortcut={slot >= 2 ? Keyboard.Shortcut.Common.Refresh : undefined}
      onAction={onRecheck}
    />
  );
  if (error.kind === "not-installed") {
    return (
      <ActionPanel>
        <Action title="Get Droppy" icon={Icon.Download} onAction={() => open(DROPPY_WEBSITE)} />
        {recheck(1)}
      </ActionPanel>
    );
  }
  if (error.kind === "asking") {
    return (
      <ActionPanel>
        <Action title="Show Droppy" icon={DroppyIcon} onAction={() => openDroppy()} />
        <Action title="Open MCP Droplet" icon={Icon.Plug} onAction={() => openMCPDroplet()} />
        {recheck(2)}
      </ActionPanel>
    );
  }
  if (error.kind === "failed" || error.kind === "timeout" || error.kind === "locked" || error.kind === "busy") {
    return (
      <ActionPanel>
        {recheck(0)}
        <Action title="Open Droppy" icon={DroppyIcon} onAction={() => openDroppy()} />
      </ActionPanel>
    );
  }
  return (
    <ActionPanel>
      <Action title="Open MCP Droplet" icon={Icon.Plug} onAction={() => openMCPDroplet()} />
      {recheck(1)}
    </ActionPanel>
  );
}

function SetupView({
  kind,
  error,
  missing,
  onRecheck,
}: {
  kind: "list" | "grid" | "detail";
  error: DroppyError;
  missing: DroppyScopeStatus[];
  onRecheck: () => void;
}) {
  const copy = setupCopy(error, missing);
  const actions = <SetupActions error={error} onRecheck={onRecheck} />;
  if (kind === "grid") {
    return (
      <Grid>
        <Grid.EmptyView icon={DroppyIcon} title={copy.title} description={copy.description} actions={actions} />
      </Grid>
    );
  }
  return (
    <List>
      <List.EmptyView icon={DroppyIcon} title={copy.title} description={copy.description} actions={actions} />
    </List>
  );
}
