import { LusorError, type LusorClient } from "@lusor/sdk";
import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Form,
  Icon,
  Keyboard,
  List,
  LocalStorage,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast, useLocalStorage, usePromise } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { useEffect, useRef, useState } from "react";
import {
  availablePhones,
  createAbortError,
  createClient,
  formatRelativeTime,
  isAbortError,
  isConfirmedStartRejection,
  isTaskId,
  type NormalizedSessionStatus,
  normalizeSessionStatus,
  type Phone,
  redactText,
  requestError,
  workspaceKey,
} from "./lusor";
import { PhoneScreen } from "./screen";
import { Task } from "./task";

const legacyLastTaskKey = "lastTaskId";
const lastTaskKey = "lastTaskId.v2";
const RECENT_TASKS_LIMIT = 8;
const RECENT_SESSIONS_FETCH_LIMIT = 20;

function parseLegacyTaskId(raw: unknown): string | undefined {
  if (isTaskId(raw)) return raw;
  if (typeof raw !== "string") return undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isTaskId(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

async function hasPersistedV2TaskId(): Promise<boolean> {
  const stored = await LocalStorage.getItem<string>(lastTaskKey);
  return parseLegacyTaskId(stored) !== undefined;
}

type Picker =
  | { kind: "notice"; revision: number; title: string; message: string }
  | { kind: "ready"; revision: number; phones: Phone[] };

export type RecentTask = {
  id: string;
  title: string;
  status: NormalizedSessionStatus;
  statusLabel: string;
  createdAt?: string;
  deviceId?: string;
};

type RecentTasksRead = {
  revision: number;
  items: RecentTask[];
};

const recentStatusDisplay = {
  active: { label: "Running", icon: { source: Icon.Clock, tintColor: Color.Orange } },
  awaiting_human: { label: "Waiting", icon: { source: Icon.Clock, tintColor: Color.Orange } },
  completed: { label: "Completed", icon: { source: Icon.CheckCircle, tintColor: Color.Green } },
  failed: { label: "Failed", icon: { source: Icon.XMarkCircle, tintColor: Color.Red } },
  cancelled: { label: "Stopped", icon: { source: Icon.Stop, tintColor: Color.SecondaryText } },
} satisfies Record<NormalizedSessionStatus, { label: string; icon: { source: Icon; tintColor: Color } }>;

function compactPrompt(text: string | null | undefined, secret: string): string {
  const trimmed = text?.replace(/\s+/g, " ").trim();
  if (!trimmed) return "Phone task";
  const safe = redactText(trimmed, secret);
  return safe.length > 96 ? `${safe.slice(0, 93).trimEnd()}...` : safe;
}

function isNotFoundError(error: unknown): boolean {
  return error instanceof LusorError && error.statusCode === 404;
}

export async function loadRecentTasks(params: {
  client: Pick<LusorClient, "sessions" | "getAgentStatus">;
  signal: AbortSignal | undefined;
  secret: string;
}): Promise<RecentTask[]> {
  const { client, signal, secret } = params;
  const sessions = await client.sessions.list({ limit: RECENT_SESSIONS_FETCH_LIMIT }, { abortSignal: signal });
  if (signal?.aborted) throw createAbortError();

  const items: RecentTask[] = [];
  let cursor = 0;

  while (items.length < RECENT_TASKS_LIMIT && cursor < sessions.length) {
    const needed = RECENT_TASKS_LIMIT - items.length;
    const batch = sessions.slice(cursor, cursor + needed);
    cursor += batch.length;

    const results = await Promise.all(
      batch.map(async (session): Promise<RecentTask | null> => {
        if (!session || !isTaskId(session.id)) return null;

        let status: NormalizedSessionStatus | undefined;
        try {
          // INVARIANT: Probe agent status so unsupported Search sessions (404) are excluded from Recent tasks.
          const agentStatus = await client.getAgentStatus({ id: session.id, expiresIn: 60 }, { abortSignal: signal });
          status = normalizeSessionStatus(agentStatus.status);
        } catch (error) {
          if (signal?.aborted || isAbortError(error)) throw createAbortError();
          if (isNotFoundError(error)) return null;
          const fallback = await session.status({}, { abortSignal: signal }).catch(() => undefined);
          if (signal?.aborted) throw createAbortError();
          status = normalizeSessionStatus(fallback?.status);
        }

        const resolvedStatus = status ?? (session.error ? "failed" : session.completedAt ? "completed" : "active");
        const display = recentStatusDisplay[resolvedStatus];
        const rawName = "name" in session && typeof session.name === "string" ? session.name : undefined;
        return {
          id: session.id,
          title: compactPrompt(rawName?.trim() || session.prompt, secret),
          status: resolvedStatus,
          statusLabel: display.label,
          createdAt: session.createdAt,
          deviceId: session.deviceId && isTaskId(session.deviceId) ? session.deviceId : undefined,
        };
      }),
    );

    if (signal?.aborted) throw createAbortError();
    for (const item of results) {
      if (item) items.push(item);
    }
  }

  return items;
}

export default function ControlPhone() {
  const [clientState, setClientState] = useState(() => ({ client: createClient(), revision: 0 }));
  const { client, revision } = clientState;
  const {
    value: storedLast,
    setValue: saveLastTask,
    isLoading: isLastTaskLoading,
  } = useLocalStorage<string>(lastTaskKey);
  const [sessionLast, setSessionLast] = useState<string>();
  const [legacyLast, setLegacyLast] = useState<string>();
  const migratedLegacy = useRef(false);
  const latestStartedRef = useRef<string | undefined>(undefined);
  const saveLastTaskRef = useRef(saveLastTask);
  saveLastTaskRef.current = saveLastTask;

  useEffect(() => {
    if (isLastTaskLoading || migratedLegacy.current) return;
    let active = true;
    void (async () => {
      try {
        const rawLegacy = await LocalStorage.getItem<string>(legacyLastTaskKey);
        if (!active) return;
        migratedLegacy.current = true;
        if (rawLegacy === undefined) return;
        const legacyId = parseLegacyTaskId(rawLegacy);
        if (legacyId) {
          if (!isTaskId(storedLast) && !latestStartedRef.current) {
            setLegacyLast(legacyId);
            await saveLastTaskRef.current(legacyId);
          }
          // INVARIANT: Keep the legacy ID until v2 is confirmed persisted in LocalStorage.
          if (!(await hasPersistedV2TaskId())) return;
        }
        await LocalStorage.removeItem(legacyLastTaskKey);
      } catch {
        return;
      }
    })();
    return () => {
      active = false;
    };
  }, [isLastTaskLoading, storedLast]);

  const last = sessionLast ?? (isTaskId(storedLast) ? storedLast : legacyLast);
  const abortable = useRef<AbortController | null>(null);
  const sessionsAbortable = useRef<AbortController | null>(null);

  const { data, isLoading: isPhonesLoading } = usePromise(
    async (activeClient: LusorClient | null, fetchRevision: number): Promise<Picker> => {
      if (!activeClient) throw createAbortError();
      const signal = abortable.current?.signal;
      try {
        const devices = await activeClient.devices.list({}, { abortSignal: signal });
        if (signal?.aborted) throw createAbortError();
        const phones = availablePhones(devices);
        return phones.length
          ? { kind: "ready", revision: fetchRevision, phones }
          : {
              kind: "notice",
              revision: fetchRevision,
              title: devices.length ? "No phones available" : "No phones paired",
              message: devices.length
                ? "Reconnect or unpause a phone in Lusor, then refresh."
                : "Pair a phone in Lusor, then refresh.",
            };
      } catch (error) {
        if (signal?.aborted || isAbortError(error)) {
          throw createAbortError();
        }
        return {
          kind: "notice",
          revision: fetchRevision,
          title: "Couldn't load phones",
          message: requestError(error, "Check your connection and refresh."),
        };
      }
    },
    [client, revision],
    {
      abortable,
      execute: client !== null,
      onError: () => {},
    },
  );

  const { data: recentData, isLoading: isRecentLoading } = usePromise(
    async (activeClient: LusorClient | null, fetchRevision: number): Promise<RecentTasksRead> => {
      if (!activeClient) throw createAbortError();
      const signal = sessionsAbortable.current?.signal;
      try {
        const items = await loadRecentTasks({
          client: activeClient,
          signal,
          secret: workspaceKey(),
        });
        return { revision: fetchRevision, items };
      } catch (error) {
        if (signal?.aborted || isAbortError(error)) {
          throw createAbortError();
        }
        return { revision: fetchRevision, items: [] };
      }
    },
    [client, revision],
    {
      abortable: sessionsAbortable,
      execute: client !== null,
      onError: () => {},
    },
  );

  async function handleTaskStarted(id: string) {
    latestStartedRef.current = id;
    setSessionLast(id);
    await saveLastTask(id);
    if (await hasPersistedV2TaskId().catch(() => false)) {
      await LocalStorage.removeItem(legacyLastTaskKey).catch(() => {});
    }
  }

  const settings = <Action title="Open Extension Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />;
  if (!client) {
    return (
      <List>
        <List.EmptyView
          title="Add a workspace API key"
          description="Enter your Lusor key in extension settings."
          actions={<ActionPanel>{settings}</ActionPanel>}
        />
      </List>
    );
  }

  const picker = !isPhonesLoading && data?.revision === revision ? data : undefined;
  const phones = picker?.kind === "ready" ? picker.phones : [];
  const recentTasks = recentData?.revision === revision ? recentData.items : [];
  const showPinnedLast = last !== undefined && !recentTasks.some((item) => item.id === last);
  const hasAnyItems = showPinnedLast || recentTasks.length > 0;
  const resolvePhone = (phoneId: string) => phones.find((phone) => phone.id === phoneId);
  const renderNewTask = (phone: Phone) => <NewTask client={client} phone={phone} onStarted={handleTaskStarted} />;

  const tools = (
    <ActionPanel.Section>
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={() => setClientState((current) => ({ client: createClient(), revision: current.revision + 1 }))}
      />
      {settings}
    </ActionPanel.Section>
  );

  return (
    <List isLoading={isPhonesLoading || isRecentLoading} searchBarPlaceholder="Find a phone or recent task...">
      {showPinnedLast && (
        <List.Item
          title="Last Task"
          icon={Icon.Clock}
          subtitle={last}
          keywords={[last]}
          actions={
            <ActionPanel>
              <Action.Push
                title="View Last Task"
                icon={Icon.Clock}
                target={
                  <Task
                    client={client}
                    id={last}
                    resolvePhone={resolvePhone}
                    renderNewTask={renderNewTask}
                    onTaskStarted={handleTaskStarted}
                  />
                }
              />
              {tools}
            </ActionPanel>
          }
        />
      )}
      {picker?.kind === "notice" &&
        (hasAnyItems ? (
          <List.Item
            title={picker.title}
            subtitle={picker.message}
            icon={Icon.Info}
            actions={<ActionPanel>{tools}</ActionPanel>}
          />
        ) : (
          <List.EmptyView
            title={picker.title}
            description={picker.message}
            icon={Icon.Mobile}
            actions={<ActionPanel>{tools}</ActionPanel>}
          />
        ))}
      {picker?.kind === "ready" && (
        <List.Section title="Connected phones">
          {picker.phones.map((phone) => (
            <List.Item
              key={phone.id}
              title={phone.name}
              icon={Icon.Mobile}
              subtitle={phone.platform}
              accessories={[{ text: phone.suffix, tooltip: phone.id }]}
              keywords={[phone.id, phone.platform ?? ""]}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="New Task"
                    icon={Icon.Pencil}
                    target={<NewTask client={client} phone={phone} onStarted={handleTaskStarted} />}
                  />
                  <Action.Push
                    title="View Screen"
                    icon={Icon.Image}
                    target={<PhoneScreen client={client} phone={phone} newTaskTarget={renderNewTask(phone)} />}
                  />
                  {tools}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
      {recentTasks.length > 0 && (
        <List.Section title="Recent tasks">
          {recentTasks.map((item) => {
            const display = recentStatusDisplay[item.status];
            const relative = formatRelativeTime(item.createdAt);
            const accessory = relative ? `${item.statusLabel} · ${relative}` : item.statusLabel;
            return (
              <List.Item
                key={item.id}
                title={item.title}
                icon={display.icon}
                accessories={[{ text: accessory, tooltip: item.id }]}
                keywords={[item.id, item.statusLabel]}
                actions={
                  <ActionPanel>
                    <Action.Push
                      title="View Task"
                      icon={Icon.Eye}
                      target={
                        <Task
                          client={client}
                          id={item.id}
                          deviceId={item.deviceId}
                          resolvePhone={resolvePhone}
                          renderNewTask={renderNewTask}
                          onTaskStarted={handleTaskStarted}
                        />
                      }
                    />
                    {tools}
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}

type Submission =
  | { kind: "editing"; error?: string }
  | { kind: "sending" }
  | { kind: "started"; id: string }
  | { kind: "error"; message: string };

function NewTask({
  client,
  phone,
  onStarted,
}: {
  client: LusorClient;
  phone: Phone;
  onStarted: (id: string) => Promise<void>;
}) {
  const submitted = useRef(false);
  const [prompt, setPrompt] = useState("");
  const [state, setState] = useState<Submission>({ kind: "editing" });

  async function submit({ prompt: submittedPrompt }: { prompt: string }) {
    if (submitted.current) return;
    const rawPrompt = submittedPrompt ?? prompt;
    setPrompt(rawPrompt);
    const text = rawPrompt.trim();
    if (!text || text.length > 8192) {
      setState({
        kind: "editing",
        error: text ? "Use 8,192 characters or fewer." : "Describe what you want the phone to do.",
      });
      return false;
    }
    const key = workspaceKey();
    if (key && text.includes(key)) {
      setState({ kind: "editing", error: "Remove the workspace key from your task." });
      return false;
    }
    submitted.current = true;
    setState({ kind: "sending" });
    let id: string;
    try {
      const task = await client.startAgent({
        device: phone.id,
        prompt: text,
        "Idempotency-Key": randomUUID(),
        expiresIn: 60,
      });
      if (!isTaskId(task.id)) throw new Error("Missing task ID");
      id = task.id;
    } catch (error) {
      if (isConfirmedStartRejection(error)) {
        const message = requestError(error, "Couldn't start the task. Check your task and try again.");
        submitted.current = false;
        setState({ kind: "editing", error: message });
        await showFailureToast(message, { title: "Couldn't start the task" });
        return;
      }
      setState({
        kind: "error",
        message: requestError(
          error,
          "Check Lusor before sending another task. The request may have reached your phone.",
        ),
      });
      return;
    }
    try {
      await onStarted(id);
    } catch {
      await showFailureToast("Keep this view open to follow the task.", {
        title: "Task started, but its ID wasn't saved",
      });
    }
    setState({ kind: "started", id });
  }

  if (state.kind === "started") {
    return (
      <Task
        client={client}
        id={state.id}
        deviceId={phone.id}
        resolvePhone={(phoneId) => (phoneId === phone.id ? phone : undefined)}
        renderNewTask={(nextPhone) => <NewTask client={client} phone={nextPhone} onStarted={onStarted} />}
        onTaskStarted={onStarted}
      />
    );
  }
  if (state.kind === "sending") return <Detail isLoading markdown="Starting task..." />;
  if (state.kind === "error") {
    return (
      <Detail
        markdown={`## Couldn't confirm the task started\n\n${state.message}\n\nPress Escape to return to your phones.`}
      />
    );
  }
  return (
    <Form
      navigationTitle="New Task"
      enableDrafts={false}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Start Task" icon={Icon.Play} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Phone" text={`${phone.name} · ${phone.id}`} />
      <Form.TextArea
        id="prompt"
        title="Task"
        placeholder="What should Lusor do on this phone?"
        value={prompt}
        autoFocus
        storeValue={false}
        error={state.error}
        onChange={(value) => {
          setPrompt(value);
          if (state.error) setState({ kind: "editing" });
        }}
      />
      <Form.Description text="Tasks use workspace credits and can keep running after you close Raycast. Don't enter passwords here." />
    </Form>
  );
}
