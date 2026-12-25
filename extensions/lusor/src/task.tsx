import type { Lusor, LusorClient } from "@lusor/sdk";
import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Detail,
  Icon,
  Keyboard,
  open,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { createAbortError, requestError, workspaceKey } from "./lusor";

type TaskRead = {
  id: string;
  task: Lusor.AgentTaskStatus;
  seq: number;
};

type RecordingRead = {
  id: string;
  playable: boolean;
};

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
    await showFailureToast("Refresh the task and try again.", { title: "Couldn't open the browser" });
  }
}

export function Task({ client, id }: { client: LusorClient; id: string }) {
  const [stopWarning, setStopWarning] = useState<string>();
  const stopping = useRef(false);
  const openingLive = useRef(false);
  const activeIdRef = useRef<string | null>(id);
  const liveAbortRef = useRef<AbortController | null>(null);
  const taskAbortable = useRef<AbortController | null>(null);
  const recordingAbortable = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);
  const appliedSeqRef = useRef(0);
  const terminalRef = useRef(false);
  const latestTaskRef = useRef<Lusor.AgentTaskStatus | undefined>(undefined);
  const pendingReadRef = useRef<TaskRead | null>(null);

  useEffect(() => {
    activeIdRef.current = id;
    requestSeqRef.current += 1;
    appliedSeqRef.current = requestSeqRef.current;
    terminalRef.current = false;
    latestTaskRef.current = undefined;
    pendingReadRef.current = null;
    setStopWarning(undefined);
    return () => {
      activeIdRef.current = null;
      pendingReadRef.current = null;
      liveAbortRef.current?.abort();
    };
  }, [id]);

  const {
    data: taskRead,
    error: taskError,
    isLoading: isTaskLoading,
    revalidate: revalidateTask,
    mutate: mutateTask,
  } = usePromise(
    async (activeClient: LusorClient, taskId: string): Promise<TaskRead> => {
      const pending = pendingReadRef.current;
      if (pending && pending.id === taskId) {
        pendingReadRef.current = null;
        if (pending.seq < appliedSeqRef.current || (terminalRef.current && isActiveStatus(pending.task.status))) {
          throw createAbortError();
        }
        return pending;
      }
      const seq = ++requestSeqRef.current;
      const signal = taskAbortable.current?.signal;
      let task: Lusor.AgentTaskStatus;
      try {
        task = await activeClient.getAgentStatus({ id: taskId, expiresIn: 300 }, { abortSignal: signal });
      } catch (error) {
        if (signal?.aborted) throw createAbortError();
        throw error;
      }
      if (signal?.aborted || activeIdRef.current !== taskId) {
        throw createAbortError();
      }
      if (seq < appliedSeqRef.current || (terminalRef.current && isActiveStatus(task.status))) {
        throw createAbortError();
      }
      appliedSeqRef.current = seq;
      latestTaskRef.current = task;
      if (!isActiveStatus(task.status)) {
        terminalRef.current = true;
        liveAbortRef.current?.abort();
        setStopWarning(undefined);
      }
      return { id: taskId, task, seq };
    },
    [client, id],
    {
      abortable: taskAbortable,
      onError: () => {},
    },
  );

  const task = taskRead?.id === id ? taskRead.task : undefined;
  const active = task !== undefined && isActiveStatus(task.status);
  const isTerminal = task !== undefined && !active;

  const { data: recordingRead, revalidate: revalidateRecording } = usePromise(
    async (activeClient: LusorClient, taskId: string): Promise<RecordingRead> => {
      const signal = recordingAbortable.current?.signal;
      try {
        const recording = await activeClient.session(taskId).recording({}, { abortSignal: signal });
        if (signal?.aborted || activeIdRef.current !== taskId) {
          throw createAbortError();
        }
        return { id: taskId, playable: hasPlayableRecording(recording) };
      } catch (error) {
        if (signal?.aborted || (error instanceof Error && error.name === "AbortError")) {
          throw createAbortError();
        }
        return { id: taskId, playable: false };
      }
    },
    [client, id],
    {
      abortable: recordingAbortable,
      execute: isTerminal,
      onError: () => {},
    },
  );

  useEffect(() => {
    if (task?.status !== "processing" || isTaskLoading) return;
    const timer = setTimeout(() => {
      void revalidateTask();
    }, 5000);
    return () => clearTimeout(timer);
  }, [id, task?.status, taskRead?.seq, isTaskLoading, revalidateTask]);

  function refresh() {
    pendingReadRef.current = null;
    void revalidateTask();
    if (isTerminal) {
      void revalidateRecording();
    }
  }

  async function openLiveView() {
    if (openingLive.current) return;
    openingLive.current = true;
    const seq = ++requestSeqRef.current;
    const controller = new AbortController();
    liveAbortRef.current = controller;
    try {
      const latest = await client.getAgentStatus({ id, expiresIn: 300 }, { abortSignal: controller.signal });
      if (controller.signal.aborted || activeIdRef.current !== id) return;

      if (terminalRef.current) {
        await showFailureToast("This task is no longer running.", { title: "Live view unavailable" });
        return;
      }

      if (seq < appliedSeqRef.current) {
        const current = latestTaskRef.current;
        if (current && !isActiveStatus(current.status)) {
          await showFailureToast("This task is no longer running.", { title: "Live view unavailable" });
          return;
        }
        const currentUrl = watchOnlyLiveUrl(current?.liveViewUrl);
        if (!currentUrl) {
          await showFailureToast("Lusor didn't provide an active watch-only live view link.", {
            title: "Live view unavailable",
          });
          return;
        }
        await openLink(currentUrl);
        return;
      }

      const latestActive = isActiveStatus(latest.status);
      appliedSeqRef.current = seq;
      latestTaskRef.current = latest;
      if (!latestActive) {
        terminalRef.current = true;
        setStopWarning(undefined);
      }

      pendingReadRef.current = { id, task: latest, seq };
      await mutateTask(undefined, {
        optimisticUpdate: (prev) => {
          if (prev && prev.id === id && (!isActiveStatus(prev.task.status) || prev.seq > seq)) {
            return prev;
          }
          return { id, task: latest, seq };
        },
        shouldRevalidateAfter: true,
      });

      if (!latestActive) {
        await showFailureToast("This task is no longer running.", { title: "Live view unavailable" });
        return;
      }

      const freshUrl = watchOnlyLiveUrl(latest.liveViewUrl);
      if (!freshUrl) {
        await showFailureToast("Lusor didn't provide an active watch-only live view link.", {
          title: "Live view unavailable",
        });
        return;
      }

      await openLink(freshUrl);
    } catch (error) {
      if (controller.signal.aborted || activeIdRef.current !== id) return;
      await showFailureToast(
        requestError(error, "Couldn't refresh the live view link. Refresh the task and try again."),
        { title: "Live view unavailable" },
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
      await showFailureToast("The task may still start or run and use credits.", { title: "Stop not confirmed" });
    } catch (error) {
      const detail =
        "Stop could not be confirmed. This task may still start or run and use credits. Retry Stop Task, or open the task in Lusor.";
      if (activeIdRef.current === id) {
        setStopWarning(detail);
        refresh();
      }
      await showFailureToast(
        requestError(error, "The task may still start or run and use credits. Retry or check Lusor."),
        { title: "Couldn't confirm the stop" },
      );
    } finally {
      stopping.current = false;
    }
  }

  const hasError = task === undefined && taskError !== undefined && !isTaskLoading;
  const errorMessage = hasError
    ? requestError(taskError, "Check your connection and refresh. This won't restart the task.")
    : undefined;
  const replayAvailable = isTerminal && recordingRead?.id === id && recordingRead.playable;
  const live = watchOnlyLiveUrl(task?.liveViewUrl);
  const session = encodeURIComponent(id);
  const warning = stopWarning && (!task || active) ? `\n\n> **Stop not confirmed:** ${stopWarning}` : "";
  const markdown =
    (task !== undefined
      ? `## ${titles[task.status]}\n\n${description(task)}`
      : errorMessage !== undefined
        ? `## Couldn't read the task\n\n${errorMessage}`
        : "Checking task…") + warning;
  return (
    <Detail
      navigationTitle="Phone Task"
      isLoading={isTaskLoading}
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
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={refresh}
          />
          {active && live && <Action title="Open Live View (Watch Only)" icon={Icon.Eye} onAction={openLiveView} />}
          {replayAvailable && (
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
          {hasError && <Action title="Open Extension Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />}
          {active && <Action title="Stop Task" icon={Icon.Stop} style={Action.Style.Destructive} onAction={stop} />}
        </ActionPanel>
      }
    />
  );
}
