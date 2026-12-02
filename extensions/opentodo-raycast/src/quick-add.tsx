import {
  Action,
  ActionPanel,
  Form,
  Toast,
  closeMainWindow,
  popToRoot,
  showToast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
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
  labelMode: string;
};
const USE_PARSED = "__use_parsed_values__";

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
  const { data: choices, isLoading: choicesLoading } = usePromise(
    async () => {
      const [projectResponse, labelResponse] = await Promise.all([
        request<{ projects: Project[] }>("/projects"),
        request<{ labels: Label[] }>("/labels"),
      ]);
      return {
        projects: projectResponse.projects.filter((x) => !x.deleted_at),
        labels: labelResponse.labels.filter((x) => !x.deleted_at),
      };
    },
    [],
    { failureToastOptions: { title: "Could Not Load Projects and Labels" } },
  );
  const projects = choices?.projects ?? [];
  const labels = choices?.labels ?? [];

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
        values.project === USE_PARSED
          ? (p.fields.project_id as string | undefined)
          : values.project || undefined;
      const parsedLabels = Array.isArray(p.fields.labels)
        ? (p.fields.labels as Array<{ id?: string; name?: string }>)
        : [];
      const parsedLabelIds = parsedLabels.flatMap((item) =>
        item.id ? [item.id] : [],
      );
      const selectedLabels =
        values.labelMode === USE_PARSED ? parsedLabelIds : values.labels;
      const taskFields = { ...p.fields };
      delete taskFields.labels;
      delete taskFields.project_id;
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
      await showFailureToast(error, { title: "Could Not Add Task" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <Form
      isLoading={loading || choicesLoading}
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
      <Form.Dropdown
        id="project"
        title="Project"
        storeValue
        defaultValue={USE_PARSED}
      >
        <Form.Dropdown.Item value={USE_PARSED} title="Use Parsed Project" />
        <Form.Dropdown.Item value="" title="Inbox" />
        {projects.map((project) => (
          <Form.Dropdown.Item
            key={project.id}
            value={project.id}
            title={project.name}
          />
        ))}
      </Form.Dropdown>
      <Form.Dropdown
        id="labelMode"
        title="Labels"
        storeValue
        defaultValue={USE_PARSED}
      >
        <Form.Dropdown.Item value={USE_PARSED} title="Use Parsed Labels" />
        <Form.Dropdown.Item value="custom" title="Choose Labels" />
      </Form.Dropdown>
      <Form.TagPicker id="labels" title="Choose Labels" storeValue>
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
