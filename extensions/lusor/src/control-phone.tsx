import type { LusorClient } from "@lusor/sdk";
import {
  Action,
  ActionPanel,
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
  isConfirmedStartRejection,
  isTaskId,
  type Phone,
  requestError,
  workspaceKey,
} from "./lusor";
import { Task } from "./task";

const legacyLastTaskKey = "lastTaskId";
const lastTaskKey = "lastTaskId.v2";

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

type Picker =
  | { kind: "notice"; revision: number; title: string; message: string }
  | { kind: "ready"; revision: number; phones: Phone[] };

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
        if (!isTaskId(storedLast) && !latestStartedRef.current && legacyId) {
          setLegacyLast(legacyId);
          await saveLastTaskRef.current(legacyId);
          if ((await LocalStorage.getItem<string>(lastTaskKey)) === undefined) return;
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

  const { data, isLoading } = usePromise(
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
        if (signal?.aborted || (error instanceof Error && error.name === "AbortError")) {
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

  async function handleTaskStarted(id: string) {
    latestStartedRef.current = id;
    setSessionLast(id);
    await saveLastTask(id);
    await LocalStorage.removeItem(legacyLastTaskKey).catch(() => {});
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

  const picker = !isLoading && data?.revision === revision ? data : undefined;
  const tools = (
    <ActionPanel.Section>
      <Action
        title="Refresh Phones"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={() => setClientState((current) => ({ client: createClient(), revision: current.revision + 1 }))}
      />
      {settings}
    </ActionPanel.Section>
  );
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Find a phone or the last task…">
      {last && (
        <List.Item
          title="Last Task"
          icon={Icon.Clock}
          subtitle={last}
          keywords={[last]}
          actions={
            <ActionPanel>
              <Action.Push title="View Last Task" icon={Icon.Clock} target={<Task client={client} id={last} />} />
              {tools}
            </ActionPanel>
          }
        />
      )}
      {picker?.kind === "notice" &&
        (last ? (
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
                  {tools}
                </ActionPanel>
              }
            />
          ))}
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

  if (state.kind === "started") return <Task client={client} id={state.id} />;
  if (state.kind === "sending") return <Detail isLoading markdown="Starting task…" />;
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
