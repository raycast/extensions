import type { Lusor, LusorClient } from "@lusor/sdk";
import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Detail,
  Icon,
  Keyboard,
  open,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { type ReactElement, useEffect, useMemo, useRef, useState } from "react";
import {
  createAbortError,
  isAbortError,
  isConfirmedStartRejection,
  isTaskId,
  type Phone,
  requestError,
  workspaceKey,
} from "./lusor";
import { PhoneScreen } from "./screen";
import {
  formatTaskOutputForClipboard,
  isActiveTaskStatus,
  isReplayFramePending,
  latestReplayTarget,
  parseTaskEvents,
  renderTaskMarkdown,
  type ReplayTarget,
  resolveReplayPollState,
} from "./task-format";

type TaskRead = {
  id: string;
  task: Lusor.AgentTaskStatus;
  seq: number;
};

type EventsRead = {
  id: string;
  events: Lusor.SessionEvent[];
  seq: number;
};

type RecordingRead = {
  id: string;
  playable: boolean;
};

type ReplayRead = {
  id: string;
  seq: number;
  frameUrl?: string;
  fulfilledTargetKey?: string;
  failed: boolean;
};

const LIVE_VIEW_URL_PATTERN = /^https:\/\/app\.lusor\.ai\/live\/[A-Za-z0-9_-]{22}$/;
const POLL_INTERVAL_MS = 2000;
const MAX_TERMINAL_REPLAY_RETRIES = 3;

const statusTags = {
  processing: { text: "Running", color: Color.Orange },
  awaiting_human: { text: "Waiting for you", color: Color.Orange },
  completed: { text: "Completed", color: Color.Green },
  failed: { text: "Failed", color: Color.Red },
  cancelled: { text: "Stopped", color: Color.SecondaryText },
} satisfies Record<Lusor.AgentTaskStatus["status"], { text: string; color: Color }>;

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

function hasTerminalEvent(events: readonly Lusor.SessionEvent[]): boolean {
  return events.some(
    (event) =>
      event.type === "session_completed" ||
      event.type === "session_failed" ||
      event.type === "session_cancelled" ||
      event.type === "done",
  );
}

function acceptedStopOutcome(result: Lusor.StopSessionResult, id: string): "stopping" | "cancelled" | null {
  if (result.ok !== true || result.sessionId !== id) return null;
  if (result.status === "stopping") return "stopping";
  if (result.status === "cancelled" && result.reason === "parked_session_cancelled") return "cancelled";
  return null;
}

async function openLink(url: string) {
  try {
    await open(url);
  } catch {
    await showFailureToast("Refresh the task and try again.", { title: "Couldn't open the browser" });
  }
}

export function Task({
  client,
  id,
  deviceId,
  resolvePhone,
  renderNewTask,
  onTaskStarted,
}: {
  client: LusorClient;
  id: string;
  deviceId?: string;
  resolvePhone?: (phoneId: string) => Phone | undefined;
  renderNewTask?: (phone: Phone) => ReactElement;
  onTaskStarted?: (id: string) => Promise<void>;
}) {
  const { push } = useNavigation();
  const [stopWarning, setStopWarning] = useState<string>();
  const stopping = useRef(false);
  const repeating = useRef(false);
  const openingLive = useRef(false);
  const activeIdRef = useRef<string | null>(id);
  const liveAbortRef = useRef<AbortController | null>(null);
  const taskAbortable = useRef<AbortController | null>(null);
  const eventsAbortable = useRef<AbortController | null>(null);
  const recordingAbortable = useRef<AbortController | null>(null);
  const replayAbortable = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);
  const appliedSeqRef = useRef(0);
  const eventsSeqRef = useRef(0);
  const appliedEventsSeqRef = useRef(0);
  const replaySeqRef = useRef(0);
  const appliedReplaySeqRef = useRef(0);
  const terminalRef = useRef(false);
  const terminalEventsRef = useRef<string | null>(null);
  const terminalReplayRetriesRef = useRef(0);
  const latestTaskRef = useRef<Lusor.AgentTaskStatus | undefined>(undefined);
  const latestEventsRef = useRef<Lusor.SessionEvent[]>([]);
  const latestReplayFrameRef = useRef<{ id: string; frameUrl: string } | undefined>(undefined);
  const replayTargetRef = useRef<ReplayTarget | undefined>(undefined);
  const replayPendingRef = useRef(false);
  const isReplayLoadingRef = useRef(false);
  const pendingReadRef = useRef<TaskRead | null>(null);

  useEffect(() => {
    activeIdRef.current = id;
    requestSeqRef.current += 1;
    appliedSeqRef.current = requestSeqRef.current;
    eventsSeqRef.current += 1;
    appliedEventsSeqRef.current = eventsSeqRef.current;
    replaySeqRef.current += 1;
    appliedReplaySeqRef.current = replaySeqRef.current;
    terminalRef.current = false;
    terminalEventsRef.current = null;
    terminalReplayRetriesRef.current = 0;
    latestTaskRef.current = undefined;
    latestEventsRef.current = [];
    latestReplayFrameRef.current = undefined;
    replayTargetRef.current = undefined;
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
        if (pending.seq < appliedSeqRef.current || (terminalRef.current && isActiveTaskStatus(pending.task.status))) {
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
      if (seq < appliedSeqRef.current || (terminalRef.current && isActiveTaskStatus(task.status))) {
        throw createAbortError();
      }
      appliedSeqRef.current = seq;
      latestTaskRef.current = task;
      if (!isActiveTaskStatus(task.status)) {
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

  const { data: eventsRead, revalidate: revalidateEvents } = usePromise(
    async (activeClient: LusorClient, taskId: string): Promise<EventsRead> => {
      const seq = ++eventsSeqRef.current;
      const signal = eventsAbortable.current?.signal;
      try {
        const response = await activeClient.session(taskId).events({}, { abortSignal: signal });
        if (signal?.aborted || activeIdRef.current !== taskId || seq < appliedEventsSeqRef.current) {
          throw createAbortError();
        }
        const events = Array.isArray(response.data) ? response.data : [];
        appliedEventsSeqRef.current = seq;
        latestEventsRef.current = events;
        return { id: taskId, events, seq };
      } catch (error) {
        if (signal?.aborted || isAbortError(error)) {
          throw createAbortError();
        }
        return { id: taskId, events: latestEventsRef.current, seq };
      }
    },
    [client, id],
    {
      abortable: eventsAbortable,
      onError: () => {},
    },
  );

  const task = taskRead?.id === id ? taskRead.task : undefined;
  const active = task !== undefined && isActiveTaskStatus(task.status);
  const isTerminal = task !== undefined && !active;
  const events = useMemo(() => (eventsRead?.id === id ? eventsRead.events : []), [eventsRead, id]);
  const replayTarget = useMemo(() => latestReplayTarget(events), [events]);
  replayTargetRef.current = replayTarget;
  const hasReplayTrigger = replayTarget !== undefined;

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
        if (signal?.aborted || isAbortError(error)) {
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

  const {
    data: replayRead,
    isLoading: isReplayLoading,
    revalidate: revalidateReplay,
  } = usePromise(
    async (
      activeClient: LusorClient,
      taskId: string,
      _terminal: boolean,
      _replayTargetKey: string | undefined,
    ): Promise<ReplayRead> => {
      void _terminal;
      void _replayTargetKey;
      const seq = ++replaySeqRef.current;
      const requestedTarget = replayTargetRef.current;
      const signal = replayAbortable.current?.signal;
      const previousFrameUrl =
        latestReplayFrameRef.current?.id === taskId ? latestReplayFrameRef.current.frameUrl : undefined;
      try {
        const replay = await activeClient.session(taskId).replay({}, { abortSignal: signal });
        if (signal?.aborted || activeIdRef.current !== taskId || seq < appliedReplaySeqRef.current) {
          throw createAbortError();
        }
        const resolved = resolveReplayPollState({
          replay,
          target: requestedTarget,
          previousFrameUrl,
        });
        appliedReplaySeqRef.current = seq;
        if (resolved.frameUrl) {
          latestReplayFrameRef.current = { id: taskId, frameUrl: resolved.frameUrl };
        }
        return {
          id: taskId,
          seq,
          frameUrl: resolved.frameUrl,
          fulfilledTargetKey: resolved.fulfilledTargetKey,
          failed: false,
        };
      } catch (error) {
        if (
          signal?.aborted ||
          isAbortError(error) ||
          activeIdRef.current !== taskId ||
          seq < appliedReplaySeqRef.current
        ) {
          throw createAbortError();
        }
        const resolved = resolveReplayPollState({
          target: requestedTarget,
          previousFrameUrl,
          failed: true,
        });
        return {
          id: taskId,
          seq,
          frameUrl: resolved.frameUrl,
          fulfilledTargetKey: undefined,
          failed: true,
        };
      }
    },
    [client, id, isTerminal, replayTarget?.key],
    {
      abortable: replayAbortable,
      execute: isTerminal || hasReplayTrigger,
      onError: () => {},
    },
  );

  const replayPending = isReplayFramePending({
    target: replayTarget,
    fulfilledTargetKey: replayRead?.id === id ? replayRead.fulfilledTargetKey : undefined,
    lastReadFailed: replayRead?.id === id ? replayRead.failed : false,
  });
  replayPendingRef.current = replayPending;
  isReplayLoadingRef.current = isReplayLoading;

  useEffect(() => {
    if (!active || isTaskLoading) return;
    const timer = setTimeout(() => {
      void revalidateTask();
      void revalidateEvents();
      if (replayPendingRef.current && !isReplayLoadingRef.current) {
        void revalidateReplay();
      }
    }, POLL_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [id, active, taskRead?.seq, isTaskLoading, revalidateTask, revalidateEvents, revalidateReplay]);

  useEffect(() => {
    if (!isTerminal || !replayPending || isReplayLoading) return;
    if (terminalReplayRetriesRef.current >= MAX_TERMINAL_REPLAY_RETRIES) return;
    const timer = setTimeout(() => {
      terminalReplayRetriesRef.current += 1;
      void revalidateReplay();
    }, POLL_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [id, isTerminal, replayPending, isReplayLoading, replayRead?.seq, revalidateReplay]);

  useEffect(() => {
    if (!isTerminal || terminalEventsRef.current === id) return;
    terminalEventsRef.current = id;
    if (!hasTerminalEvent(events)) {
      void revalidateEvents();
    }
  }, [id, isTerminal, events, revalidateEvents]);

  function refresh() {
    pendingReadRef.current = null;
    terminalReplayRetriesRef.current = 0;
    void revalidateTask();
    void revalidateEvents();
    if (isTerminal) {
      void revalidateRecording();
    }
    if (isTerminal || hasReplayTrigger) {
      void revalidateReplay();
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
        if (current && !isActiveTaskStatus(current.status)) {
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

      const latestActive = isActiveTaskStatus(latest.status);
      appliedSeqRef.current = seq;
      latestTaskRef.current = latest;
      if (!latestActive) {
        terminalRef.current = true;
        setStopWarning(undefined);
      }

      pendingReadRef.current = { id, task: latest, seq };
      await mutateTask(undefined, {
        optimisticUpdate: (prev) => {
          if (prev && prev.id === id && (!isActiveTaskStatus(prev.task.status) || prev.seq > seq)) {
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

  const secret = workspaceKey();
  const timeline = useMemo(() => parseTaskEvents(events, secret), [events, secret]);
  const hasError = task === undefined && taskError !== undefined && !isTaskLoading;
  const errorMessage = hasError
    ? requestError(taskError, "Check your connection and refresh. This won't restart the task.")
    : undefined;
  const replayAvailable = isTerminal && recordingRead?.id === id && recordingRead.playable;
  const replayFrameUrl =
    replayRead?.id === id
      ? replayRead.frameUrl
      : latestReplayFrameRef.current?.id === id
        ? latestReplayFrameRef.current.frameUrl
        : undefined;
  const live = watchOnlyLiveUrl(task?.liveViewUrl);
  const session = encodeURIComponent(id);
  const resolvedDeviceId = timeline.deviceId ?? deviceId;
  const targetPhone: Phone | undefined = resolvedDeviceId
    ? (resolvePhone?.(resolvedDeviceId) ?? {
        id: resolvedDeviceId,
        name: "Phone",
        platform: undefined,
        suffix: resolvedDeviceId.slice(-6),
      })
    : undefined;

  async function repeatTask() {
    if (repeating.current || !targetPhone) return;
    const promptText = timeline.prompt?.trim();
    if (!promptText && !timeline.promptContainsKey) return;
    const key = workspaceKey();
    if (timeline.promptContainsKey || (key && promptText && promptText.includes(key))) {
      await showFailureToast("This task prompt contained your workspace key and can't be repeated.", {
        title: "Couldn't repeat task",
      });
      return;
    }
    if (!promptText) return;
    if (promptText.length > 8192) {
      await showFailureToast("Use 8,192 characters or fewer.", { title: "Couldn't repeat task" });
      return;
    }

    repeating.current = true;
    const toast = await showToast(Toast.Style.Animated, "Starting task...");
    let nextId: string;
    try {
      const started = await client.startAgent({
        device: targetPhone.id,
        prompt: promptText,
        "Idempotency-Key": randomUUID(),
        expiresIn: 60,
      });
      if (!isTaskId(started.id)) throw new Error("Missing task ID");
      nextId = started.id;
    } catch (error) {
      const fallback = isConfirmedStartRejection(error)
        ? "Couldn't start the task. Check your phone and try again."
        : "Check Lusor before sending another task. The request may have reached your phone.";
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't start the task";
      toast.message = requestError(error, fallback);
      repeating.current = false;
      return;
    }

    try {
      await onTaskStarted?.(nextId);
    } catch {
      await showFailureToast("Keep this view open to follow the task.", {
        title: "Task started, but its ID wasn't saved",
      });
    }

    toast.style = Toast.Style.Success;
    toast.title = "Task started";
    toast.message = targetPhone.name;
    repeating.current = false;

    if (activeIdRef.current === id) {
      push(
        <Task
          client={client}
          id={nextId}
          deviceId={targetPhone.id}
          resolvePhone={resolvePhone}
          renderNewTask={renderNewTask}
          onTaskStarted={onTaskStarted}
        />,
      );
    }
  }

  const copyableOutput = useMemo(
    () => formatTaskOutputForClipboard({ task, errorMessage, timeline, secret }),
    [task, errorMessage, timeline, secret],
  );

  const markdown = renderTaskMarkdown({
    task,
    errorMessage,
    timeline,
    replayFrameUrl,
    stopWarning,
    secret,
  });

  const statusTag = task ? statusTags[task.status] : undefined;

  return (
    <Detail
      navigationTitle="Phone Task"
      isLoading={isTaskLoading}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          {statusTag && (
            <Detail.Metadata.TagList title="Status">
              <Detail.Metadata.TagList.Item text={statusTag.text} color={statusTag.color} />
            </Detail.Metadata.TagList>
          )}
          <Detail.Metadata.Label title="Task ID" text={id} />
          {(eventsRead?.id === id || timeline.steps.length > 0) && (
            <Detail.Metadata.Label title="Steps" text={String(timeline.steps.length)} />
          )}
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
          {copyableOutput.length > 0 && (
            <Action.CopyToClipboard
              title="Copy Output"
              icon={Icon.Clipboard}
              content={copyableOutput}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          )}
          {targetPhone && timeline.prompt && (
            <Action title="Repeat Task on This Phone" icon={Icon.ArrowClockwise} onAction={repeatTask} />
          )}
          {targetPhone && renderNewTask && (
            <Action.Push title="New Task on This Phone" icon={Icon.Plus} target={renderNewTask(targetPhone)} />
          )}
          {active && live && <Action title="Open Live View (Watch Only)" icon={Icon.Eye} onAction={openLiveView} />}
          {targetPhone && (
            <Action.Push
              title="View Phone Screen"
              icon={Icon.Image}
              target={<PhoneScreen client={client} phone={targetPhone} newTaskTarget={renderNewTask?.(targetPhone)} />}
            />
          )}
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
