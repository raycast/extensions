import { Action, ActionPanel, Form, Icon, closeMainWindow, useNavigation } from "@raycast/api";
import { createDeeplink } from "@raycast/utils";
import { useEffect, useState } from "react";
import { useAggregateSnapshot } from "../hooks/use-aggregate-snapshot";
import { useHerdrSnapshot } from "../hooks/use-herdr-snapshot";
import { agentIcon, agentTitle } from "../lib/agent-appearance";
import { findTarget } from "../lib/aggregate";
import { type AgentDestination, prepareAgentPane } from "../lib/agent-launch";
import { focusResource, runHerdr, sendAgentPrompt } from "../lib/herdr";
import { parseEnvironment, parseShellWords } from "../lib/parsers";
import type { StartAgentPreset } from "../lib/start-agent-preset";
import { revealFocusedHerdr } from "../lib/terminal";
import { AGENT_KINDS, type AgentInfo, type AgentKind, type HerdrSnapshot, type HerdrTarget } from "../lib/types";
import { ErrorView, runAction } from "../lib/ui";
import { DirectoryField } from "./directory-field";

const NAME_PATTERN = /^[a-z][a-z0-9_-]{0,31}$/;

// Herdr rejects a name any live agent already holds, so a defaulted name (the
// kind) gets a numeric suffix instead of failing the launch.
function defaultAgentName(kind: AgentKind, agents: AgentInfo[]): string {
  const taken = new Set(agents.map((agent) => agent.name).filter(Boolean));
  if (!taken.has(kind)) return kind;
  for (let suffix = 2; ; suffix++) {
    const candidate = `${kind}-${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

function getDestinationTitle(destination: AgentDestination, snapshot?: HerdrSnapshot): string {
  if (destination === "new-workspace") return "New Workspace";
  if (destination === "split-right") return "Split Right";
  if (destination === "split-down") return "Split Down";
  if (destination.startsWith("tab:")) {
    const workspace = snapshot?.workspaces.find((item) => item.workspace_id === destination.slice(4));
    return `New Tab in ${workspace?.label || "Workspace"}`;
  }
  const pane = snapshot?.panes.find((item) => item.pane_id === destination.slice(5));
  return pane?.label || pane?.terminal_title_stripped || pane?.cwd || "Selected Pane";
}

export function StartAgentForm({
  initialPaneId,
  initialValues = {},
  target,
  onDone,
}: {
  initialPaneId?: string;
  initialValues?: StartAgentPreset;
  target?: HerdrTarget;
  onDone?: () => void | Promise<void>;
}) {
  const single = useHerdrSnapshot();
  const aggregate = useAggregateSnapshot();
  // The effective target is the form's explicit prop, or the target saved in
  // a quicklink/launch context. Without either, the legacy single-target
  // preference decides where this form writes.
  const requestedTarget = target ?? initialValues.target;
  const effectiveTarget =
    requestedTarget && aggregate.data ? findTarget(aggregate.data.targets, requestedTarget) : requestedTarget;
  // Never fall back to the local/selected-machine default when a targeted
  // quicklink's machine is unavailable; the form shows an error instead.
  const targetForActions = requestedTarget ? effectiveTarget : undefined;
  const snapshot = requestedTarget || target ? aggregate : single;
  const { pop } = useNavigation();
  const [destination, setDestination] = useState<AgentDestination>(
    initialPaneId ? `pane:${initialPaneId}` : (initialValues.destination ?? "new-workspace"),
  );
  const [name, setName] = useState(initialValues.name ?? "");
  const [kind, setKind] = useState<AgentKind>(initialValues.kind ?? "codex");
  const [cwd, setCwd] = useState<string[]>(initialValues.cwd ? [initialValues.cwd] : []);
  const [environment, setEnvironment] = useState("");
  const [argumentsText, setArgumentsText] = useState(initialValues.arguments ?? "");
  const [prompt, setPrompt] = useState(initialValues.prompt ?? "");
  const [focusAfter, setFocusAfter] = useState(initialValues.focusAfter ?? true);
  const [nameError, setNameError] = useState<string>();
  const [environmentError, setEnvironmentError] = useState<string>();
  const [argumentsError, setArgumentsError] = useState<string>();

  const data = requestedTarget
    ? aggregate.data?.snapshots.find((item) => item.target.key === effectiveTarget?.key)?.snapshot
    : single.data;
  const panes = (data?.panes || []).filter((pane) => !pane.agent && !pane.launch_pending);
  const createsDestination = !destination.startsWith("pane:");
  const destinationTitle = getDestinationTitle(destination, data);
  const preset: StartAgentPreset = {
    kind,
    name: name.trim() || undefined,
    destination,
    cwd: createsDestination ? cwd[0] : undefined,
    arguments: argumentsText || undefined,
    prompt: prompt || undefined,
    focusAfter,
    target: targetForActions,
  };
  const quicklinkName = `Start ${name.trim() || agentTitle(kind)} in ${destinationTitle}`;
  const quicklink = createDeeplink({ command: "start-agent", context: preset });

  useEffect(() => {
    if (!data || destination === "new-workspace") return;
    const available = destination.startsWith("pane:")
      ? data.panes.some((pane) => pane.pane_id === destination.slice(5) && !pane.agent && !pane.launch_pending)
      : destination.startsWith("tab:")
        ? data.workspaces.some((workspace) => workspace.workspace_id === destination.slice(4))
        : Boolean(data.focused_pane_id);
    if (!available) setDestination("new-workspace");
  }, [data, destination]);

  if (requestedTarget && !data && aggregate.isLoading) {
    return <Form navigationTitle="Start Agent" isLoading />;
  }
  if (requestedTarget && !data) {
    return (
      <ErrorView
        error={
          aggregate.errors.find((item) => item.target.key === effectiveTarget?.key)?.cause ??
          new Error(`${requestedTarget.label} is unavailable`)
        }
        onRetry={aggregate.revalidate}
      />
    );
  }
  if (snapshot.error && !snapshot.data) return <ErrorView error={snapshot.error} onRetry={snapshot.revalidate} />;

  async function submit(values: Form.Values) {
    if (!data) return;
    // kind/focusAfter are uncontrolled so storeValue can restore the last
    // selection. Closure state may still hold their initial defaults.
    const submittedKind = (values.kind as AgentKind | undefined) ?? kind;
    const submittedFocusAfter = (values.focusAfter as boolean | undefined) ?? focusAfter;
    const agentName = name.trim() || defaultAgentName(submittedKind, data.agents);
    if (!NAME_PATTERN.test(agentName)) {
      setNameError("Use 1–32 lowercase letters, numbers, underscores, or hyphens; start with a letter.");
      return;
    }

    let environmentValues: string[];
    let extraArguments: string[];
    try {
      environmentValues = createsDestination ? parseEnvironment(environment) : [];
      setEnvironmentError(undefined);
    } catch (error) {
      setEnvironmentError(error instanceof Error ? error.message : String(error));
      return;
    }
    try {
      extraArguments = parseShellWords(argumentsText);
      setArgumentsError(undefined);
    } catch (error) {
      setArgumentsError(error instanceof Error ? error.message : String(error));
      return;
    }

    let startedPaneId = "";
    const success = await runAction(
      `Starting ${agentTitle(submittedKind)}`,
      async () => {
        startedPaneId = await prepareAgentPane(
          destination,
          {
            name: agentName,
            cwd: createsDestination ? cwd[0] : undefined,
            environment: environmentValues,
          },
          targetForActions,
        );
        const args = [
          "agent",
          "start",
          agentName,
          "--kind",
          submittedKind,
          "--pane",
          startedPaneId,
          "--timeout",
          "60000",
        ];
        if (extraArguments.length) args.push("--", ...extraArguments);
        await runHerdr(args, { timeout: 70_000, ...(targetForActions ? { target: targetForActions } : {}) });
        // The pane id resolves unambiguously. A name may be shared.
        if (prompt.trim()) await sendAgentPrompt(startedPaneId, prompt.trim(), targetForActions);
      },
      { success: `${agentName} Started` },
    );
    if (!success) return;

    let shouldCloseRaycast = false;
    if (submittedFocusAfter) {
      // The agent is already running, so a focus failure must not surface as a
      // launch failure: re-submitting would create a duplicate destination.
      try {
        await focusResource("agent", startedPaneId, targetForActions);
        shouldCloseRaycast = await revealFocusedHerdr(targetForActions, () =>
          focusResource("agent", startedPaneId, targetForActions),
        );
      } catch {
        // Ignored.
      }
    }

    if (shouldCloseRaycast) {
      void onDone?.();
      await closeMainWindow({ clearRootSearch: true });
    } else {
      await onDone?.();
      pop();
    }
  }

  return (
    <Form
      navigationTitle="Start Agent"
      isLoading={snapshot.isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Start Agent" icon={Icon.Play} onSubmit={submit} />
          <Action.CreateQuicklink
            title={environment.trim() ? "Create Quicklink Without Environment" : "Create Quicklink"}
            icon={Icon.Link}
            quicklink={{ name: quicklinkName, link: quicklink, icon: Icon.Terminal }}
          />
        </ActionPanel>
      }
    >
      <Form.Dropdown
        id="kind"
        title="Agent"
        defaultValue={kind}
        onChange={(value) => setKind(value as AgentKind)}
        storeValue
      >
        {AGENT_KINDS.map((agentKind) => (
          <Form.Dropdown.Item
            key={agentKind}
            value={agentKind}
            title={agentTitle(agentKind)}
            icon={agentIcon(agentKind)}
          />
        ))}
      </Form.Dropdown>
      <Form.TextField
        id="name"
        title="Name"
        placeholder={`Defaults to ${kind}`}
        value={name}
        onChange={(value) => {
          setName(value);
          setNameError(undefined);
        }}
        error={nameError}
        autoFocus
      />
      <Form.Dropdown
        id="destination"
        title="Destination"
        value={destination}
        onChange={(value) => setDestination(value as AgentDestination)}
      >
        {panes.length ? (
          <Form.Dropdown.Section title="Available Panes">
            {panes.map((pane) => (
              <Form.Dropdown.Item
                key={pane.pane_id}
                value={`pane:${pane.pane_id}`}
                title={pane.label || pane.terminal_title_stripped || pane.cwd || pane.pane_id}
                icon={Icon.Terminal}
              />
            ))}
          </Form.Dropdown.Section>
        ) : null}
        <Form.Dropdown.Section title="Create">
          {(data?.workspaces || []).map((workspace) => (
            <Form.Dropdown.Item
              key={workspace.workspace_id}
              value={`tab:${workspace.workspace_id}`}
              title={`New Tab in ${workspace.label}`}
              icon={Icon.Plus}
            />
          ))}
          <Form.Dropdown.Item value="new-workspace" title="New Workspace" icon={Icon.NewDocument} />
          {data?.focused_pane_id ? (
            <Form.Dropdown.Item value="split-right" title="Split Focused Pane Right" icon={Icon.ArrowRight} />
          ) : null}
          {data?.focused_pane_id ? (
            <Form.Dropdown.Item value="split-down" title="Split Focused Pane Down" icon={Icon.ArrowDown} />
          ) : null}
        </Form.Dropdown.Section>
      </Form.Dropdown>
      {createsDestination ? (
        <>
          <DirectoryField id="cwd" title="Working Directory" value={cwd} onChange={setCwd} target={targetForActions} />
          <Form.TextArea
            id="environment"
            title="Environment"
            placeholder={"ROLE=development\nPORT=3000"}
            value={environment}
            onChange={(value) => {
              setEnvironment(value);
              setEnvironmentError(undefined);
            }}
            error={environmentError}
          />
        </>
      ) : null}
      <Form.TextField
        id="arguments"
        title="Arguments"
        placeholder="Optional agent arguments"
        value={argumentsText}
        onChange={(value) => {
          setArgumentsText(value);
          setArgumentsError(undefined);
        }}
        error={argumentsError}
      />
      <Form.TextArea
        id="prompt"
        title="Initial Prompt"
        placeholder="Sent after the agent is ready"
        value={prompt}
        onChange={setPrompt}
      />
      <Form.Checkbox
        id="focusAfter"
        label="Focus after starting"
        defaultValue={focusAfter}
        onChange={setFocusAfter}
        storeValue
      />
      <Form.Description text="Herdr waits for the agent to become interactive before sending the prompt or changing focus." />
    </Form>
  );
}
