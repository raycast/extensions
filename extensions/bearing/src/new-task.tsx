import { Action, ActionPanel, Form, Icon, popToRoot, useNavigation } from "@raycast/api";
import { useCachedPromise, useForm } from "@raycast/utils";
import { useRef } from "react";
import { act, call, dueAt, key, priorities, read, Task, timeOf, useOnce } from "./bearing";
import { addParsed, Overview } from "./parse";

type Values = { title: string; area: string; due: Date | null; priority: string; notes: string };

/** Adds a task, or changes one when `task` is given. */
export function TaskForm({ task, onSaved }: { task?: Task; onSaved?: () => void }) {
  const { pop } = useNavigation();
  const once = useOnce();
  const picked = useRef(false); // the user chose a priority, even if it was Normal again
  const { data, isLoading } = useCachedPromise(() => read<Overview>("get_overview"));
  const { handleSubmit, itemProps } = useForm<Values>({
    initialValues: {
      title: task?.title ?? "",
      area: task?.area ?? "",
      due: task?.due ? dueAt({ due: task.due, time: task.time }) : null,
      priority: String(task?.priority ?? 1),
      notes: "",
    },
    validation: { title: (v) => (v?.trim() ? undefined : "Give the task a name") },
    async onSubmit(v) {
      const args = {
        title: v.title.trim(),
        area: v.area,
        due: v.due ? key(v.due) : "",
        ...(v.due && { time: timeOf(v.due) }),
        priority: Number(v.priority),
        ...((v.notes ?? "").trim() ? { notes: (v.notes ?? "").trim() } : {}), // the Notes field only shows for new tasks
      };
      const ok = task
        ? await once(() => act("Saving", () => call("update_task", { id: task.id, ...args }), "Saved"))
        : await once(() =>
            act(
              "Adding",
              async () => {
                if (v.area || v.due) return call("add_task", args);
                const typed = await addParsed(args.title);
                // A priority picked in the form wins over one in the name.
                return call("add_task", { ...args, ...typed, ...(picked.current && { priority: args.priority }) });
              },
              `Added ${args.title}`,
            ),
          );
      if (!ok) return;
      onSaved?.();
      if (task || onSaved)
        pop(); // back to Search Tasks when it opened this form
      else await popToRoot();
    },
  });
  const areas = [...(data?.classes ?? []), ...(data?.projects ?? [])].map((a) => a.name);
  if (task?.area && !areas.includes(task.area)) areas.push(task.area);

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={task ? "Edit Task" : undefined}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={task ? "Save Task" : "Add Task"} icon={Icon.Checkmark} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField {...itemProps.title} title="Task" placeholder="Essay draft due Friday" autoFocus />
      <Form.Dropdown {...itemProps.area} title="Class or Project">
        <Form.Dropdown.Item value="" title="None" icon={Icon.Tray} />
        {areas.map((a) => (
          <Form.Dropdown.Item key={a} value={a} title={a} icon={Icon.Folder} />
        ))}
      </Form.Dropdown>
      <Form.DatePicker {...itemProps.due} title="Due" />
      <Form.Dropdown
        {...itemProps.priority}
        title="Priority"
        onChange={(v) => {
          if (v !== itemProps.priority.value) picked.current = true;
          itemProps.priority.onChange?.(v);
        }}
      >
        {priorities.map((p) => (
          <Form.Dropdown.Item
            key={p.value}
            value={String(p.value)}
            title={p.title}
            icon={{ source: Icon.Circle, tintColor: p.color }}
          />
        ))}
      </Form.Dropdown>
      {!task && <Form.TextArea {...itemProps.notes} title="Notes" placeholder="Links, details…" />}
      {!task && (
        <Form.Description text="Tip: with no class or date picked, Bearing reads them from the name, like “essay due Friday”." />
      )}
    </Form>
  );
}

export default function NewTask() {
  return <TaskForm />;
}
