import type { LusorClient } from "@lusor/sdk";
import {
  Action,
  ActionPanel,
  Detail,
  Form,
  Icon,
  List,
  LocalStorage,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { randomUUID } from "node:crypto";
import { useEffect, useRef, useState } from "react";
import { availablePhones, createClient, isTaskId, type Phone, requestError, workspaceKey } from "./lusor";
import { Task } from "./task";

const lastTaskKey = "lastTaskId";

type Picker =
  { kind: "loading" } | { kind: "notice"; title: string; message: string } | { kind: "ready"; phones: Phone[] };

export default function ControlPhone() {
  const [client, setClient] = useState(createClient);
  const [picker, setPicker] = useState<Picker>({ kind: "loading" });
  const [last, setLast] = useState<string>();

  useEffect(() => {
    LocalStorage.getItem(lastTaskKey)
      .then((id) => {
        if (isTaskId(id)) setLast((current) => current ?? id);
      })
      .catch(() => showToast(Toast.Style.Failure, "Couldn't load the last task ID"));
  }, []);

  useEffect(() => {
    if (!client) return;
    const controller = new AbortController();
    setPicker({ kind: "loading" });
    client.devices
      .list({}, { abortSignal: controller.signal })
      .then((devices) => {
        if (controller.signal.aborted) return;
        const phones = availablePhones(devices);
        setPicker(
          phones.length
            ? { kind: "ready", phones }
            : {
                kind: "notice",
                title: devices.length ? "No phones available" : "No phones paired",
                message: devices.length
                  ? "Reconnect or unpause a phone in Lusor, then refresh."
                  : "Pair a phone in Lusor, then refresh.",
              },
        );
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setPicker({
            kind: "notice",
            title: "Couldn't load phones",
            message: requestError(error, "Check your connection and refresh."),
          });
        }
      });
    return () => controller.abort();
  }, [client]);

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

  const tools = (
    <ActionPanel.Section>
      <Action
        title="Refresh Phones"
        icon={Icon.ArrowClockwise}
        shortcut={{ modifiers: ["cmd"], key: "r" }}
        onAction={() => setClient(createClient())}
      />
      {settings}
    </ActionPanel.Section>
  );
  return (
    <List isLoading={picker.kind === "loading"} searchBarPlaceholder="Find a phone or the last task…">
      {last && (
        <List.Item
          title="Last Task"
          icon={Icon.Clock}
          subtitle={last}
          keywords={[last]}
          actions={
            <ActionPanel>
              <Action.Push title="View Last Task" target={<Task client={client} id={last} />} />
              {tools}
            </ActionPanel>
          }
        />
      )}
      {picker.kind === "notice" &&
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
      {picker.kind === "ready" && (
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
                    target={<NewTask client={client} phone={phone} onStarted={setLast} />}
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

function NewTask({ client, phone, onStarted }: { client: LusorClient; phone: Phone; onStarted: (id: string) => void }) {
  const submitted = useRef(false);
  const [state, setState] = useState<Submission>({ kind: "editing" });

  async function submit({ prompt }: { prompt: string }) {
    if (submitted.current) return;
    const text = prompt.trim();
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
      setState({
        kind: "error",
        message: requestError(
          error,
          "Check Lusor before sending another task. The request may have reached your phone.",
        ),
      });
      return;
    }
    onStarted(id);
    try {
      await LocalStorage.setItem(lastTaskKey, id);
    } catch {
      void showToast(
        Toast.Style.Failure,
        "Task started, but its ID wasn't saved",
        "Keep this view open to follow the task.",
      );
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
        autoFocus
        storeValue={false}
        error={state.error}
        onChange={() => {
          if (state.error) setState({ kind: "editing" });
        }}
      />
      <Form.Description text="Tasks use workspace credits and can keep running after you close Raycast. Don't enter passwords here." />
    </Form>
  );
}
