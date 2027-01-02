import {
  Action, ActionPanel, Color, Detail, Icon, List, getPreferenceValues, open, openExtensionPreferences,
  showToast, Toast, useNavigation,
} from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type Inventory, type Lifecycle, type Workspace, Operation, type OperationState,
  listWorkspaces, resolveDwork, successfulActivation, verifyFolder, verifyRegisteredFolder,
} from "./dwork";

let active: Operation | undefined;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function statusText(row: Workspace): string {
  const values: Record<string, string> = {
    host_only: "Host Only",
    containers: "Containers",
    directory_unavailable: "Directory Unavailable",
    docker_unavailable: "Docker Unavailable",
    different_target: "Different Docker Target",
  };
  return values[row.status] ?? row.status;
}

function statusIcon(row: Workspace) {
  if (!row.directory_available || ["docker_unavailable", "different_target"].includes(row.status)) {
    return { source: Icon.ExclamationMark, tintColor: Color.Orange };
  }
  if ((row.containers?.running ?? 0) > 0 || row.tasks.running > 0 || (row.hostServices?.active ?? 0) > 0) {
    return { source: Icon.CircleFilled, tintColor: Color.Green };
  }
  return { source: Icon.Circle, tintColor: Color.SecondaryText };
}

async function openFolder(path: string) {
  try {
    await open(await verifyFolder(path));
  } catch (error) {
    await showToast({ style: Toast.Style.Failure, title: "Cannot Open Workspace", message: errorMessage(error) });
  }
}

async function openRegisteredFolder(operation: Operation, isMounted: () => boolean) {
  try {
    const path = await verifyRegisteredFolder(operation.executable, operation.workspace);
    if (isMounted()) await open(path);
  } catch (error) {
    if (isMounted()) await showToast({ style: Toast.Style.Failure, title: "Cannot Open Workspace", message: errorMessage(error) });
  }
}

function markdownLog(value: string) {
  // Literal text, not interpreted Markdown (no remote images, links, or actions).
  return value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").split("\n").map((line) => "    " + line).join("\n");
}

function OperationView({ operation, onFinished, openAfter }: {
  operation: Operation; onFinished(): void; openAfter: boolean;
}) {
  const [state, setState] = useState<OperationState>(operation.snapshot());
  const [answering, setAnswering] = useState(false);
  const completed = useRef(false);
  const mounted = useRef(true);
  const { pop } = useNavigation();

  useEffect(() => {
    mounted.current = true;
    const unsubscribe = operation.subscribe(setState);
    return () => {
      mounted.current = false;
      unsubscribe();
      operation.abandon();
    };
  }, [operation]);

  useEffect(() => {
    if (state.running || completed.current) return;
    completed.current = true;
    onFinished();
    if (openAfter && successfulActivation(operation.action, state)) void openRegisteredFolder(operation, () => mounted.current);
  }, [state, onFinished, operation, openAfter]);

  const answer = async (approve: boolean) => {
    if (!state.prompt || answering) return;
    setAnswering(true);
    try {
      await operation.answer(state.prompt.id, approve);
    } catch (error) {
      await showToast({ style: Toast.Style.Failure, title: "Confirmation Not Accepted", message: errorMessage(error) });
    } finally { setAnswering(false); }
  };

  const failed = state.exitCode !== 0 || state.error;
  const title = state.running ? (state.prompt ? "Review the Dwork Plan" : "Dwork Is Working…") :
    failed ? "Operation Failed" : state.declined ? "Operation Declined or Incomplete" : "Dwork Finished";
  const guidance = state.prompt ?
    "Review the actual CLI output below, including the latest plan and confirmation. Choose **Approve This Prompt** or **Decline This Prompt**. Each later question needs a separate answer." :
    state.running ? "Waiting for Dwork. Unanswered questions expire without approval." :
    state.declined ? "A confirmation was declined or the view was closed. Some earlier approved steps may already have run. Refresh before retrying." :
    "Dwork reported its exit status. Refresh the workspace list to inspect actual state.";
  const markdown = "# " + title + "\n\n" + guidance +
    (state.prompt ? "\n\n## Current Question\n\n" + markdownLog(state.prompt.prompt) : "") +
    (state.error ? "\n\n## Error\n\n" + markdownLog(state.error) : "") +
    "\n\n## Live CLI Output\n\n" + markdownLog(state.output || "Preparing…");

  return <Detail
    navigationTitle={operation.workspace.name}
    markdown={markdown}
    isLoading={state.running && !state.prompt}
    actions={<ActionPanel>
      {state.prompt && !answering && !state.output.includes("[Output limit exceeded;") && <ActionPanel.Section>
        <Action title="Approve This Prompt" icon={Icon.CheckCircle} onAction={() => answer(true)} />
        <Action title="Decline This Prompt" icon={Icon.XMarkCircle} onAction={() => answer(false)} />
      </ActionPanel.Section>}
      {!state.running && <>
        <Action title="Back to Workspaces" icon={Icon.ArrowLeft} onAction={pop} />
        {successfulActivation(operation.action, state) && <Action title="Open Workspace Folder" icon={Icon.Folder} onAction={() => openRegisteredFolder(operation, () => mounted.current)} />}
      </>}
      <Action.CopyToClipboard title="Copy CLI Output" content={state.output} />
    </ActionPanel>}
  />;
}

export default function Workspaces() {
  const { dworkExecutable } = getPreferenceValues<{ dworkExecutable?: string }>();
  const [inventory, setInventory] = useState<Inventory>();
  const [executable, setExecutable] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(Boolean(active?.snapshot().running));
  const [error, setError] = useState<string>();
  const generation = useRef(0);
  const mounted = useRef(true);
  const { push } = useNavigation();

  const refresh = useCallback(async () => {
    const request = ++generation.current;
    setLoading(true);
    setError(undefined);
    try {
      const file = await resolveDwork(dworkExecutable);
      const data = await listWorkspaces(file);
      if (mounted.current && request === generation.current) {
        setExecutable(file);
        setInventory(data);
      }
    } catch (error) {
      if (mounted.current && request === generation.current) {
        setExecutable(undefined);
        setInventory(undefined);
        setError(errorMessage(error));
      }
    } finally {
      if (mounted.current && request === generation.current) setLoading(false);
    }
  }, [dworkExecutable]);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    return () => { mounted.current = false; generation.current++; };
  }, [refresh]);

  useEffect(() => {
    if (!active?.snapshot().running) return;
    return active.subscribe((state) => setBusy(state.running));
  }, []);

  const run = (action: Lifecycle, row: Workspace, openAfter = false) => {
    if (!executable || active?.snapshot().running) {
      void showToast({ style: Toast.Style.Failure, title: "Dwork Is Busy or Unavailable" });
      return;
    }
    const operation = new Operation(executable, action, row);
    active = operation;
    setBusy(true);
    const unsubscribe = operation.subscribe((state) => {
      if (!state.running) {
        unsubscribe();
        if (active === operation) active = undefined;
        if (mounted.current) {
          setBusy(false);
          void refresh();
        }
      }
    });
    push(<OperationView operation={operation} openAfter={openAfter} onFinished={() => undefined} />);
    void operation.start();
  };

  const generalActions = <ActionPanel>
    <Action title="Refresh Workspaces" icon={Icon.ArrowClockwise} onAction={refresh} />
    <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
  </ActionPanel>;

  return <List
    isLoading={loading || busy}
    searchBarPlaceholder="Find a registered workspace…"
    navigationTitle="Dwork Workspaces"
    actions={generalActions}
  >
    {!inventory?.workspaces.length && <List.EmptyView
      icon={error ? Icon.ExclamationMark : Icon.Folder}
      title={error ? "Dwork Unavailable" : loading ? "Loading Workspaces" : "No Registered Workspaces"}
      description={error ?? (loading ? "Reading Dwork status…" : "Register projects with Dwork, then refresh here.")}
      actions={generalActions}
    />}
    {inventory?.workspaces.map((row) => {
      const canStart = Boolean(executable) && row.directory_available && !busy;
      const canStop = Boolean(executable) && !busy;
      return <List.Item
        key={row.name}
        title={row.name}
        subtitle={row.path}
        icon={statusIcon(row)}
        keywords={[row.status, row.path]}
        accessories={[
          { text: statusText(row), tooltip: "Dwork Status" },
          ...(row.containers ? [{ text: row.containers.running + "/" + row.containers.total, tooltip: "Running / total owned containers" }] : []),
          ...(row.hostServices?.total ? [{
            text: row.hostServices.active + (row.hostServices.unknown ? "+" : "") + "/" + row.hostServices.total + " hosts",
            tooltip: "Known active / total registered host services" +
              (row.hostServices.unknown ? "; " + row.hostServices.unknown + " unavailable or unknown" : "") +
              " (not an HTTP readiness check)",
          }] : []),
          { text: String(row.tasks.running) + " tasks", tooltip: row.tasks.unresolved + " unresolved tracked tasks" },
          ...(row.protected ? [{ icon: Icon.Lock, tooltip: "Contains protected workloads; Dwork enforces the locks" }] : []),
        ]}
        actions={<ActionPanel>
          <ActionPanel.Section>
            {canStart && <Action title="Switch Workspace and Open Folder" icon={Icon.ArrowRight} onAction={() => run("switch", row, true)} />}
            {row.directory_available && <Action title="Open Workspace Folder" icon={Icon.Folder} onAction={() => openFolder(row.path)} />}
            {canStart && <Action title="Start Workspace" icon={Icon.Play} onAction={() => run("up", row)} />}
            {canStart && <Action title="Switch Workspace" icon={Icon.ArrowRight} onAction={() => run("switch", row)} />}
            {canStop && <Action title="Stop Workspace" icon={Icon.Stop} onAction={() => run("down", row)} />}
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action title="Refresh Workspaces" icon={Icon.ArrowClockwise} onAction={refresh} />
            <Action.CopyToClipboard title="Copy Workspace Path" content={row.path} />
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel.Section>
        </ActionPanel>}
      />;
    })}
    {inventory?.dockerError && <List.Section title="Docker Observation">
      <List.Item title="Docker Status Unavailable" subtitle={inventory.dockerError} icon={Icon.ExclamationMark} actions={generalActions} />
    </List.Section>}
  </List>;
}
