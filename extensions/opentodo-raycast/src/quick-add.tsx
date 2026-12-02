import {
  Action,
  ActionPanel,
  Form,
  Toast,
  showToast,
  closeMainWindow,
  popToRoot,
} from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { request } from "./api";

type Parsed = {
  title: string;
  fields: Record<string, unknown>;
  chips: Array<{ kind: string; text: string }>;
};
type Created = { id: string; title: string; reused?: string };
type Project = { id: string; name: string; deleted_at?: string | null };
type Label = { id: string; name: string; deleted_at?: string | null };
type FormValues = {
  text: string;
  notes: string;
  project: string;
  labels: string[];
};

function formatEstimate(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours}h ${remainder}m` : `${hours}h`;
}

export default function QuickAdd() {
  const [text, setText] = useState("");
  const [parsed, setParsed] = useState<Parsed>();
  const parseRequestId = useRef(0);
  const parseTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const [loading, setLoading] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [labels, setLabels] = useState<Label[]>([]);

  useEffect(() => {
    void Promise.all([
      request<{ projects: Project[] }>("/projects"),
      request<{ labels: Label[] }>("/labels"),
    ])
      .then(([p, l]) => {
        setProjects(p.projects.filter((x) => !x.deleted_at));
        setLabels(l.labels.filter((x) => !x.deleted_at));
      })
      .catch((error) =>
        showToast({
          style: Toast.Style.Failure,
          title: "Could Not Load Projects and Labels",
          message: String(error),
        }),
      );
  }, []);

  useEffect(
    () => () => {
      if (parseTimer.current) clearTimeout(parseTimer.current);
    },
    [],
  );

  function parse(value: string) {
    setText(value);
    if (parseTimer.current) clearTimeout(parseTimer.current);
    const requestId = ++parseRequestId.current;
    if (!value.trim()) {
      setParsed(undefined);
      return;
    }
    parseTimer.current = setTimeout(() => {
      void request<Parsed>("/quick-add/parse", {
        method: "POST",
        body: JSON.stringify({ line: value }),
      })
        .then((result) => {
          if (requestId === parseRequestId.current) {
            setParsed(result);
          }
        })
        .catch(() => {
          if (requestId === parseRequestId.current) {
            setParsed(undefined);
          }
        });
    }, 300);
  }

  async function submit(values: FormValues) {
    if (!values.text.trim()) return;
    setLoading(true);
    try {
      // Use the server's live parser response directly for dates, times, projects, and other NLP fields.
      // The OpenTodo quick-add endpoint is the sole parser for the submitted line.
      const submittedLine = values.text.trim();
      const p = await request<Parsed>("/quick-add/parse", {
        method: "POST",
        body: JSON.stringify({ line: submittedLine }),
      });
      setParsed(p);
      const selectedProject =
        values.project || (p.fields.project_id as string | undefined);
      const parsedLabels = Array.isArray(p.fields.labels)
        ? (p.fields.labels as Array<{ id?: string; name?: string }>)
        : [];
      const parsedLabelIds = parsedLabels.flatMap((item) =>
        item.id ? [item.id] : [],
      );
      const selectedLabels = values.labels.length
        ? values.labels
        : parsedLabelIds;
      const taskFields = { ...p.fields };
      delete taskFields.labels;
      const estimateMinutes =
        typeof taskFields.estimate_minutes === "number"
          ? taskFields.estimate_minutes
          : undefined;
      delete taskFields.estimate_minutes;
      const task = await request<Created>("/tasks?default_reminder=true", {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({
          title: p.title || values.text.trim(),
          ...taskFields,
          ...(estimateMinutes ? { estimate_minutes: estimateMinutes } : {}),
          ...(selectedProject ? { project_id: selectedProject } : {}),
          ...(selectedLabels.length ? { labels: selectedLabels } : {}),
          ...(values.notes.trim() ? { description: values.notes.trim() } : {}),
        }),
      });
      await showToast({
        style: Toast.Style.Success,
        title: task.reused ? "Existing Task Reopened" : "Task Added",
        message: `${task.title}${estimateMinutes ? ` · Estimate: ${estimateMinutes}m` : ""}`,
      });
      await closeMainWindow();
      await popToRoot();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could Not Add Task",
        message: String(error),
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <Form
      isLoading={loading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Task" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="text"
        title="Task"
        placeholder="e.g. Send proposal today at 1pm +30m p1"
        value={text}
        onChange={parse}
        autoFocus
      />
      <Form.Description
        title="Natural Language"
        text={
          parsed
            ? `Preview: ${parsed.title}${parsed.chips?.length ? ` · ${parsed.chips.map((chip) => chip.text).join(" · ")}` : ""}${typeof parsed.fields.estimate_minutes === "number" ? ` · Estimate: ${formatEstimate(parsed.fields.estimate_minutes)}` : ""}`
            : "Type a task. Choose a project and labels below; dates, priority, and estimates are interpreted by OpenTodo."
        }
      />
      <Form.Dropdown id="project" title="Project" storeValue>
        <Form.Dropdown.Item value="" title="Inbox" />
        {projects.map((project) => (
          <Form.Dropdown.Item
            key={project.id}
            value={project.id}
            title={project.name}
          />
        ))}
      </Form.Dropdown>
      <Form.TagPicker id="labels" title="Labels" storeValue>
        {labels.map((label) => (
          <Form.TagPicker.Item
            key={label.id}
            value={label.id}
            title={label.name}
          />
        ))}
      </Form.TagPicker>
      <Form.TextArea
        id="notes"
        title="Notes"
        placeholder="Additional Markdown details (optional)"
      />
    </Form>
  );
}
