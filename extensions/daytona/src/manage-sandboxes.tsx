import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Icon,
  List,
  Toast,
  open,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import type { Sandbox } from "@daytona/sdk/v2";
import { useMemo } from "react";
import { createDaytonaClient } from "./daytona-client";
import { getSandboxUrl, getWebTerminalUrl, V0_DASHBOARD_URL } from "./dashboard-url";
import { setToastFailure } from "./daytona-toast";
import { isBeingCreated, isComingUp, isResting, isWaitingToStart, startSandbox } from "./sandbox-lifecycle";
import { useSandboxList } from "./use-sandbox-list";

const ALREADY_STARTED = "Sandbox has already started";

const START_ERRORS: Record<string, string> = {
  queue_timed_out: "There was no free capacity in time",
  boot_timed_out: "The sandbox did not boot in time",
  image_build_timed_out: "The image was not built in time",
};

export default function ManageSandboxesCommand() {
  const { sandboxes, isLoading, loadingError, loadSandboxes, updateSandbox } = useSandboxList();

  function getStateAccessory(sandbox: Sandbox): List.Item.Accessory {
    const { state, error, lastError } = sandbox;

    if (isWaitingToStart(sandbox)) {
      return {
        tag: { value: "Waiting to Start", color: Color.Yellow },
        tooltip: "Starts when there is free capacity and its image is ready",
      };
    }
    if (isComingUp(sandbox)) return { tag: { value: "Starting", color: Color.Blue } };
    if (state === "started") return { tag: { value: "Started", color: Color.Green } };
    if (isResting(sandbox)) {
      return {
        tag: { value: state === "stopped" ? "Stopped" : "Paused", color: Color.Orange },
        tooltip: lastError === "QUEUE_TIMEOUT" ? "The last start found no free capacity in time" : undefined,
      };
    }
    if (state === "error") {
      return { tag: { value: "Error", color: Color.Red }, tooltip: error && (START_ERRORS[error] ?? error) };
    }

    return { tag: { value: state, color: Color.SecondaryText } };
  }

  function getLastActivity(sandbox: Sandbox): string | undefined {
    return sandbox.lifecyclePolicy?.lastActivityAt || sandbox.updatedAt || sandbox.createdAt;
  }

  function getDateAccessory(sandbox: Sandbox): List.Item.Accessory | null {
    const value = getLastActivity(sandbox);
    if (!value) return null;

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;

    return { date, tooltip: "Last Activity" };
  }

  function getKeywords(sandbox: Sandbox): string[] {
    const { id, region, cpu, memoryMib = 0, diskMib = 0 } = sandbox;
    return [id, region || "", `${cpu}cpu`, `${memoryMib / 1024}gib`, `${diskMib / 1024}gib`];
  }

  async function runSandboxAction(
    sandbox: Sandbox,
    options: {
      loadingTitle: string;
      successTitle: string;
      /** Returns a title to show instead of `successTitle`, if there is one. */
      run: (refreshedSandbox: Sandbox) => Promise<string | void>;
    },
  ) {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: options.loadingTitle,
    });

    let refreshedSandbox: Sandbox | undefined;

    try {
      refreshedSandbox = await createDaytonaClient().get(sandbox.id);
      const title = await options.run(refreshedSandbox);
      toast.style = Toast.Style.Success;
      toast.title = title ?? options.successTitle;
      toast.message = refreshedSandbox.name || refreshedSandbox.id;
    } catch (error) {
      setToastFailure(toast, "Operation failed", error);
    } finally {
      if (refreshedSandbox) updateSandbox(refreshedSandbox);
    }
  }

  async function handleStart(sandbox: Sandbox) {
    await runSandboxAction(sandbox, {
      loadingTitle: "Starting sandbox",
      successTitle: "Sandbox started",
      run: async (current) => ((await startSandbox(current)) ? undefined : "Sandbox is waiting to start"),
    });
  }

  async function handleCancelStart(sandbox: Sandbox) {
    await runSandboxAction(sandbox, {
      loadingTitle: "Canceling start",
      successTitle: "Start canceled",
      run: async (current) => {
        // It can have started since the list was read. Then a stop would end what runs in it.
        if (current.state === "started") return ALREADY_STARTED;
        // Daytona drops a pending start when the sandbox is stopped.
        await current.stop();
      },
    });
  }

  async function handleStop(sandbox: Sandbox) {
    await runSandboxAction(sandbox, {
      loadingTitle: "Stopping sandbox",
      successTitle: "Sandbox stopped",
      run: async (current) => {
        await current.stop();
      },
    });
  }

  async function handleDelete(sandbox: Sandbox) {
    const isNew = isBeingCreated(sandbox);
    const confirmed = await confirmAlert({
      title: isNew ? "Cancel Creation?" : "Delete Sandbox?",
      message: `This will permanently delete ${sandbox.name || sandbox.id}.`,
      primaryAction: {
        title: "Delete",
        style: Alert.ActionStyle.Destructive,
      },
    });

    if (!confirmed) return;

    await runSandboxAction(sandbox, {
      loadingTitle: isNew ? "Canceling creation" : "Deleting sandbox",
      successTitle: isNew ? "Creation canceled" : "Sandbox deleted",
      run: async (current) => {
        if (isNew && current.state === "started") return ALREADY_STARTED;
        await current.delete();
      },
    });
  }

  async function handleOpenWebTerminal(sandbox: Sandbox) {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Opening web terminal",
    });

    let current: Sandbox | undefined;

    try {
      current = await createDaytonaClient().get(sandbox.id);
      if (current.state !== "started") {
        toast.title = "Starting sandbox";
      }

      if (current.state === "started" || (await startSandbox(current))) {
        await open(getWebTerminalUrl(current.id));
        toast.title = "Web terminal opened";
        toast.message = current.name || current.id;
      } else {
        toast.title = "Sandbox is waiting to start";
        toast.message = "Open the web terminal once it has started";
      }
      toast.style = Toast.Style.Success;
    } catch (error) {
      setToastFailure(toast, "Failed to open web terminal", error);
    } finally {
      if (current) updateSandbox(current);
    }
  }

  const sortedSandboxes = useMemo(
    () =>
      [...sandboxes].sort((a, b) => {
        const aDate = new Date(getLastActivity(a) || 0).getTime();
        const bDate = new Date(getLastActivity(b) || 0).getTime();
        return bDate - aDate;
      }),
    [sandboxes],
  );

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter sandboxes by name or ID"
      isShowingDetail={false}
      filtering={true}
    >
      {loadingError ? (
        <List.EmptyView
          title="Failed to load sandboxes"
          description={loadingError}
          actions={
            <ActionPanel>
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={loadSandboxes} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : null}

      {!loadingError && sortedSandboxes.length === 0 && !isLoading ? (
        <List.EmptyView
          title="No sandboxes found"
          description="Create one with the Create Sandbox command. Sandboxes from Daytona v0 are not listed here: find them in the v0 dashboard."
          actions={
            <ActionPanel>
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={loadSandboxes} />
              <Action.OpenInBrowser title="Open Daytona V0 Dashboard" url={V0_DASHBOARD_URL} />
            </ActionPanel>
          }
        />
      ) : null}

      {sortedSandboxes.map((sandbox) => {
        const accessories: List.Item.Accessory[] = [getStateAccessory(sandbox)];
        const dateAccessory = getDateAccessory(sandbox);
        if (dateAccessory) accessories.push(dateAccessory);

        const canStart = isResting(sandbox) && !sandbox.startPending;
        // Only a persistent sandbox can be stopped. An ephemeral one can only be deleted.
        const canStop = sandbox.state === "started" && sandbox.persistent !== false;

        return (
          <List.Item
            key={sandbox.id}
            title={sandbox.name || sandbox.id}
            subtitle={sandbox.id}
            accessories={accessories}
            keywords={getKeywords(sandbox)}
            actions={
              <ActionPanel>
                {canStop ? (
                  <Action
                    title="Stop Sandbox"
                    icon={Icon.Stop}
                    onAction={() => handleStop(sandbox)}
                    shortcut={{ modifiers: ["cmd"], key: "s" }}
                  />
                ) : null}
                {canStart ? (
                  <Action
                    title={sandbox.state === "paused" ? "Resume Sandbox" : "Start Sandbox"}
                    icon={Icon.Play}
                    onAction={() => handleStart(sandbox)}
                    shortcut={{ modifiers: ["cmd"], key: "s" }}
                  />
                ) : null}
                {sandbox.startPending ? (
                  <Action
                    title="Cancel Start"
                    icon={Icon.XMarkCircle}
                    onAction={() => handleCancelStart(sandbox)}
                    shortcut={{
                      macOS: { modifiers: ["cmd"], key: "s" },
                      Windows: { modifiers: ["ctrl"], key: "s" },
                    }}
                  />
                ) : null}
                {sandbox.state === "started" || canStart || sandbox.startPending ? (
                  <Action
                    title="Open Web Terminal"
                    icon={Icon.Terminal}
                    onAction={() => handleOpenWebTerminal(sandbox)}
                    shortcut={{ modifiers: ["cmd"], key: "t" }}
                  />
                ) : null}
                <Action
                  title="Open in Dashboard"
                  icon={Icon.Globe}
                  onAction={() => open(getSandboxUrl(sandbox.id))}
                  shortcut={{ modifiers: ["cmd"], key: "o" }}
                />
                <Action
                  title={isBeingCreated(sandbox) ? "Cancel Creation" : "Delete Sandbox"}
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  onAction={() => handleDelete(sandbox)}
                  shortcut={{ modifiers: ["ctrl"], key: "x" }}
                />
                <Action.CopyToClipboard
                  title="Copy Sandbox ID"
                  content={sandbox.id}
                  shortcut={{ modifiers: ["cmd"], key: "." }}
                />
                <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={loadSandboxes} />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
