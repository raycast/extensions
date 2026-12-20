import type { Lusor, LusorClient } from "@lusor/sdk";
import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Detail,
  Icon,
  open,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { requestError, workspaceKey } from "./lusor";

type TaskState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; task: Lusor.AgentTaskStatus; replayAvailable: boolean };

const LOADING: TaskState = { kind: "loading" };
const LIVE_VIEW_URL_PATTERN = /^https:\/\/app\.lusor\.ai\/live\/[A-Za-z0-9_-]{22}$/;

const titles = {
  processing: "Queued or running",
  awaiting_human: "Waiting for you",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Stopped",
} satisfies Record<Lusor.AgentTaskStatus["status"], string>;

function isActiveStatus(status: Lusor.AgentTaskStatus["status"]): boolean {
  return status === "processing" || status === "awaiting_human";
}

function watchOnlyLiveUrl(url: string | undefined): string | undefined {
  return url && LIVE_VIEW_URL_PATTERN.test(url) ? url : undefined;
}

function hasPlayableRecording(recording: Lusor.SessionRecordingResponse): boolean {
  return (
    recording.recording_status === "complete" &&
    Array.isArray(recording.data?.segments) &&
    recording.data.segments.length > 0
  );
}

function acceptedStopOutcome(result: Lusor.StopSessionResult, id: string): "stopping" | "cancelled" | null {
  if (result.ok !== true || result.sessionId !== id) return null;
  if (result.status === "stopping") return "stopping";
  if (result.status === "cancelled" && result.reason === "parked_session_cancelled") return "cancelled";
  return null;
}

function plainText(value: unknown, empty: string) {
  const text = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  if (value == null || !text?.trim()) return empty;
  const key = workspaceKey();
  const safe = key ? text.replaceAll(key, "[redacted]") : text;
  let length = 3;
  for (const run of safe.matchAll(/`+/g)) length = Math.max(length, run[0].length + 1);
  const fence = "`".repeat(length);
  return `${fence}\n${safe}\n${fence}`;
}

function description(task: Lusor.AgentTaskStatus) {
  switch (task.status) {
    case "processing":
      return "This view refreshes automatically. Close Raycast and choose Last Task to check again.";
    case "awaiting_human":
      return "Open the task in Lusor to see what it needs. Don't enter passwords in Raycast.";
    case "completed":
      return plainText(task.data, "The task finished without returning a result.");
    case "failed":
      return plainText(task.error, "Lusor didn't return a reason. Open the task in Lusor for details.");
    case "cancelled":
      return "The task stopped before it finished.";
  }
}

async function openLink(url: string) {
  try {
    await open(url);
  } catch {
    await showToast(Toast.Style.Failure, "Couldn't open the browser", "Refresh the task and try again.");
  }
}

export function Task({ client, id }: { client: LusorClient; id: string }) {
  const [state, setState] = useState<TaskState>(LOADING);
  const [stopWarning, setStopWarning] = useState<string>();
  const [revision, setRevision] = useState(0);
  const stopping = useRef(false);
  const openingLive = useRef(false);
  const activeIdRef = useRef<string | null>(id);
  const liveAbortRef = useRef<AbortController | null>(null);
  const statusRef = useRef<Lusor.AgentTaskStatus["status"] | undefined>(undefined);
  const refresh = () => setRevision((value) => value + 1);

  useEffect(() => {
    activeIdRef.current = id;
    statusRef.current = undefined;
    setStopWarning(undefined);
    setState(LOADING);
    return () => {
      activeIdRef.current = null;
      liveAbortRef.current?.abort();
    };
  }, [id]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer: NodeJS.Timeout | undefined;
    async function read() {
      try {
        const task = await client.getAgentStatus({ id, expiresIn: 300 }, { abortSignal: signal });
        if (signal.aborted) return;
        statusRef.current = task.status;
        if (isActiveStatus(task.status)) {
          setState({ kind: "ready", task, replayAvailable: false });
          if (task.status === "processing") timer = setTimeout(read, 5000);
          return;
        }
        setStopWarning(undefined);
        setState({ kind: "ready", task, replayAvailable: false });
        const recording = await client
          .session(id)
          .recording({}, { abortSignal: signal })
          .catch(() => null);
        if (signal.aborted) return;
        if (recording && hasPlayableRecording(recording)) {
          setState({ kind: "ready", task, replayAvailable: true });
        }
      } catch (error) {
        if (!signal.aborted) {
          setState({
            kind: "error",
            message: requestError(error, "Check your connection and refresh. This won't restart the task."),
          });
        }
      }
    }
    void read();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [client, id, revision]);

  async function openLiveView() {
    if (openingLive.current) return;
    openingLive.current = true;
    const controller = new AbortController();
    liveAbortRef.current = controller;
    try {
      const latest = await client.getAgentStatus({ id, expiresIn: 300 }, { abortSignal: controller.signal });
      if (controller.signal.aborted || activeIdRef.current !== id) return;

      const previousStatus = statusRef.current;
      statusRef.current = latest.status;
      const latestActive = isActiveStatus(latest.status);
      if (!latestActive) {
        setStopWarning(undefined);
        setState({ kind: "ready", task: latest, replayAvailable: false });
        refresh();
        await showToast(Toast.Style.Failure, "Live view unavailable", "This task is no longer running.");
        return;
      }

      setState({ kind: "ready", task: latest, replayAvailable: false });
      if (latest.status === "processing" && previousStatus !== "processing") {
        refresh();
      }

      const freshUrl = watchOnlyLiveUrl(latest.liveViewUrl);
      if (!freshUrl) {
        await showToast(
          Toast.Style.Failure,
          "Live view unavailable",
          "Lusor didn't provide an active watch-only live view link.",
        );
        return;
      }

      await openLink(freshUrl);
    } catch (error) {
      if (controller.signal.aborted || activeIdRef.current !== id) return;
      await showToast(
        Toast.Style.Failure,
        "Live view unavailable",
        requestError(error, "Couldn't refresh the live view link. Refresh the task and try again."),
      );
    } finally {
      if (liveAbortRef.current === controller) liveAbortRef.current = null;
      openingLive.current = false;
    }
  }

  async function stop() {
    if (stopping.current) return;
    stopping.current = true;
    try {
      const confirmed = await confirmAlert({
        title: "Stop this task?",
        message:
          "Stop only applies once the task is running or waiting for you, not while it is queued behind another task. Stopping won't undo actions already taken on the phone, and a queued task may still start and use credits.",
        primaryAction: { title: "Stop Task", style: Alert.ActionStyle.Destructive },
      });
      if (!confirmed) return;

      const result = await client.session(id).stop();
      const outcome = acceptedStopOutcome(result, id);
      if (outcome !== null) {
        if (activeIdRef.current === id) {
          setStopWarning(undefined);
          refresh();
        }
        await showToast(Toast.Style.Success, outcome === "cancelled" ? "Task stopped" : "Stop requested");
        return;
      }

      const detail =
        result.status === "noop" && result.reason === "session_mismatch"
          ? "Stop was not applied because this task is not currently running on the phone. It may still start or run and use credits. Retry Stop Task once it starts, or open the task in Lusor."
          : "Stop was not confirmed. This task may still start or run and use credits. Retry Stop Task, or open the task in Lusor.";

      if (activeIdRef.current === id) {
        setStopWarning(detail);
        refresh();
      }
      await showToast(Toast.Style.Failure, "Stop not confirmed", "The task may still start or run and use credits.");
    } catch (error) {
      const detail =
        "Stop could not be confirmed. This task may still start or run and use credits. Retry Stop Task, or open the task in Lusor.";
      if (activeIdRef.current === id) {
        setStopWarning(detail);
        refresh();
      }
      await showToast(
        Toast.Style.Failure,
        "Couldn't confirm the stop",
        requestError(error, "The task may still start or run and use credits. Retry or check Lusor."),
      );
    } finally {
      stopping.current = false;
    }
  }

  const task = state.kind === "ready" ? state.task : undefined;
  const active = task !== undefined && isActiveStatus(task.status);
  const live = watchOnlyLiveUrl(task?.liveViewUrl);
  const session = encodeURIComponent(id);
  const warning = stopWarning && (!task || active) ? `\n\n> **Stop not confirmed:** ${stopWarning}` : "";
  const markdown =
    (state.kind === "loading"
      ? "Checking task…"
      : state.kind === "error"
        ? `## Couldn't read the task\n\n${state.message}`
        : `## ${titles[state.task.status]}\n\n${description(state.task)}`) + warning;
  return (
    <Detail
      navigationTitle="Phone Task"
      isLoading={state.kind === "loading"}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Task ID" text={id} />
          {task?.creditsUsed !== undefined && (
            <Detail.Metadata.Label title="Credits used" text={String(task.creditsUsed)} />
          )}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action
            title="Refresh Task"
            icon={Icon.ArrowClockwise}
            shortcut={{ modifiers: ["cmd"], key: "r" }}
            onAction={refresh}
          />
          {active && live && <Action title="Open Live View (Watch Only)" icon={Icon.Eye} onAction={openLiveView} />}
          {state.kind === "ready" && !active && state.replayAvailable && (
            <Action
              title="Open Replay in Lusor"
              icon={Icon.Video}
              onAction={() => openLink(`https://app.lusor.ai/replay/${session}`)}
            />
          )}
          <Action
            title="Open Task in Lusor"
            icon={Icon.Globe}
            onAction={() => openLink(`https://app.lusor.ai/session/${session}`)}
          />
          {state.kind === "error" && (
            <Action title="Open Extension Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />
          )}
          {active && <Action title="Stop Task" icon={Icon.Stop} style={Action.Style.Destructive} onAction={stop} />}
        </ActionPanel>
      }
    />
  );
}
