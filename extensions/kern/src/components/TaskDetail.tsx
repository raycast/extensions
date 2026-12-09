// A task's page: its line, notes, subtasks and what you said, with its fields alongside.
import { Detail, Icon } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";

import { call } from "../kern";
import { type Context, type Task, type TaskDetail as Full, dayName, dayOf, deadlineText, priorityIcon } from "../model";
import TaskActions, { makeChange } from "./TaskActions";

const STATUS: Record<Task["status"], string> = { todo: "To Do", later: "Later", done: "Done", canceled: "Canceled" };

/** Notes are plain text (like Apple Notes): keep their line breaks and stop stray characters reading as Markdown. */
function plain(text: string): string {
  return text
    .replace(/([\\`*_[\]#<>|])/g, "\\$1")
    .split("\n")
    .join("  \n");
}

export default function TaskDetail(props: {
  id: string;
  context: Context | undefined;
  link?: string;
  onListChange?: () => void;
}) {
  const { data, isLoading, revalidate } = useCachedPromise((id: string) => call<Full>("get_task", { id }), [props.id]);
  const today = props.context?.today ?? dayOf(new Date());

  if (!data) return <Detail isLoading={isLoading} markdown="" />;
  const t: Task = { ...data, when: data.when_date ?? undefined, deadline: data.deadline ?? undefined };

  const parts = [`# ${plain(t.title)}`];
  if (data.brief) parts.push(`*${plain(data.brief)}*`);
  if (data.description.trim()) parts.push(plain(data.description.trim()));
  if (data.children.length) {
    const done = data.children.filter((c) => c.status === "done").length;
    parts.push(
      `**Subtasks · ${done} of ${data.children.length}**\n\n` +
        data.children
          // One line each, no list bullet: the box is the mark. Two spaces end a line in Markdown.
          .map((c) => `${c.status === "done" ? "☑" : c.status === "canceled" ? "☒" : "☐"} ${plain(c.title)}`)
          .join("  \n"),
    );
  }
  if (data.raw_source && data.raw_source.trim() !== t.title.trim())
    parts.push(`**What you said**\n\n> ${plain(data.raw_source.trim())}`);

  const change = makeChange(
    async (p) => {
      await p;
      await revalidate();
      props.onListChange?.();
    },
    () => t.id,
  );

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={t.number ? `#${t.number}` : "Task"}
      markdown={parts.join("\n\n")}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Status" text={STATUS[t.status]} />
          <Detail.Metadata.Label
            title="Space"
            text={[data.space ?? "Inbox", data.section].filter(Boolean).join(" › ")}
          />
          {t.when && <Detail.Metadata.Label title="When" icon={Icon.Calendar} text={dayName(t.when, today)} />}
          {t.deadline && (
            <Detail.Metadata.Label
              title="Deadline"
              icon={Icon.Flag}
              text={`${dayName(t.deadline, today)} · ${deadlineText(t.deadline, today)}`}
            />
          )}
          {t.priority && (
            <Detail.Metadata.Label
              title="Priority"
              icon={priorityIcon(t.priority)}
              text={t.priority[0].toUpperCase() + t.priority.slice(1)}
            />
          )}
          {data.labels && data.labels.length > 0 && (
            <Detail.Metadata.TagList title="Labels">
              {data.labels.map((l) => (
                <Detail.Metadata.TagList.Item key={l} text={l} />
              ))}
            </Detail.Metadata.TagList>
          )}
          {data.rrule && <Detail.Metadata.Label title="Repeats" icon={Icon.Repeat} text="Yes" />}
          {data.reminders.length > 0 && (
            <Detail.Metadata.Label title="Reminders" icon={Icon.Bell} text={String(data.reminders.length)} />
          )}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Link title="Link" target={data.url} text={data.url.replace("https://", "")} />
        </Detail.Metadata>
      }
      actions={
        <TaskActions
          task={t}
          context={props.context}
          link={data.url}
          change={change}
          onPage
          refresh={() => void revalidate()}
        />
      }
    />
  );
}
