import {
  Action,
  ActionPanel,
  Form,
  Icon,
  List,
  Toast,
  popToRoot,
  showToast,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { useRef, useState } from "react";
import { canWrite, type TaskDraft } from "./client";
import { localDate } from "./dates";
import { client, message } from "./runtime";
import { ConnectionActions } from "./components/actions";

interface Values {
  title: string;
  description: string;
  project: string;
  priority: string;
  due: Date | null;
}

export default function CreateTask({
  onCreated,
  initialProject,
  dueToday,
}: {
  initialProject?: string;
  dueToday?: boolean;
  onCreated?: () => Promise<unknown>;
}) {
  const { pop } = useNavigation();
  const [saving, setSaving] = useState(false);
  const [titleError, setTitleError] = useState<string>();
  const pending = useRef<{ key: string; payload: string } | null>(null);
  const busy = useRef(false);
  const { data, error, isLoading, revalidate } = usePromise(
    async () => {
      const api = await client();
      const [me, projects] = await Promise.all([api.account(), api.projects()]);
      if (me.encrypted)
        throw new Error(
          "OpenTodo encrypts this account. Create tasks in the OpenTodo app.",
        );
      if (!canWrite(me.scope))
        throw new Error("Creating a task requires a full OpenTodo token.");
      return projects.filter(
        (p) => !p.archived && !p.deleted_at && p.role !== "viewer",
      );
    },
    [],
    { onError: () => {} },
  );
  async function submit(v: Values) {
    if (!data || busy.current) return;
    if (!v.title.trim()) {
      setTitleError("Enter a title.");
      return;
    }
    busy.current = true;
    setSaving(true);
    const draft: TaskDraft = {
      title: v.title.trim(),
      priority: Number(v.priority),
    };
    if (v.project) draft.project_id = v.project;
    if (v.description.trim()) draft.description = v.description.trim();
    if (v.due) draft.due = { date: localDate(v.due) };
    const payload = JSON.stringify(draft);
    if (pending.current?.payload !== payload)
      pending.current = { key: randomUUID(), payload };
    try {
      await (await client()).create(draft, pending.current.key);
    } catch (e) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not confirm creation",
        message: message(e),
      });
      busy.current = false;
      setSaving(false);
      return;
    }
    await showToast({ style: Toast.Style.Success, title: "Task created" });
    if (onCreated) {
      pop();
      await onCreated();
    } else await popToRoot();
  }
  if (error)
    return (
      <List>
        <List.EmptyView
          title="Cannot create a task"
          description={message(error)}
          icon={Icon.ExclamationMark}
          actions={
            <ActionPanel>
              <ConnectionActions />
              <Action title="Try Again" onAction={revalidate} />
            </ActionPanel>
          }
        />
      </List>
    );
  if (!data) return <Form isLoading navigationTitle="Create Task" />;
  return (
    <Form
      isLoading={isLoading || saving}
      actions={
        data && (
          <ActionPanel>
            <Action.SubmitForm title="Create Task" onSubmit={submit} />
          </ActionPanel>
        )
      }
    >
      <Form.TextField
        id="title"
        title="Title"
        placeholder="What needs doing?"
        autoFocus
        error={titleError}
        onChange={() => setTitleError(undefined)}
      />
      <Form.Dropdown id="project" title="Project" defaultValue={initialProject}>
        <Form.Dropdown.Item value="" title="Inbox" icon={Icon.Tray} />
        {data?.map((p) => (
          <Form.Dropdown.Item
            key={p.id}
            title={p.name}
            value={p.id}
            icon={Icon.Folder}
          />
        ))}
      </Form.Dropdown>
      <Form.DatePicker
        id="due"
        title="Due Date"
        type={Form.DatePicker.Type.Date}
        defaultValue={dueToday ? new Date() : undefined}
      />
      <Form.Dropdown id="priority" title="Priority" defaultValue="4">
        {[1, 2, 3, 4].map((p) => (
          <Form.Dropdown.Item
            key={p}
            value={String(p)}
            title={
              ["1 · Highest", "2 · High", "3 · Medium", "4 · Normal"][p - 1]
            }
          />
        ))}
      </Form.Dropdown>
      <Form.TextArea id="description" title="Notes" />
    </Form>
  );
}
