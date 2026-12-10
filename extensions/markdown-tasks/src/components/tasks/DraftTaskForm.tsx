import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { dateToIso, DraftTask, isoToDate, newDraftId, ProjectContext } from "../../api/ramble.service";

const INBOX = "__inbox__";

interface Values {
  title: string;
  notes: string;
  project: string;
  when: Date | null;
  due: Date | null;
}

/** Edits a draft in memory; nothing is written until the review list saves it. */
export function DraftTaskForm(props: {
  draft?: DraftTask;
  projects: ProjectContext[];
  onSubmit: (draft: DraftTask) => void;
}) {
  const { draft, projects, onSubmit } = props;
  const { pop } = useNavigation();

  function submit(values: Values) {
    if (!values.title.trim()) return;
    const project = projects.find((p) => p.relativePath === values.project);
    onSubmit({
      id: draft?.id ?? newDraftId(),
      title: values.title.trim(),
      notes: values.notes.trim() || undefined,
      projectPath: project?.relativePath,
      projectTitle: project?.title,
      // Picking a project by hand settles any AI suggestion.
      suggestedProjectPath: undefined,
      suggestedProjectTitle: undefined,
      when: dateToIso(values.when),
      due: dateToIso(values.due),
      changes: draft?.changes,
      warnings: [],
    });
    pop();
  }

  return (
    <Form
      navigationTitle={draft ? "Edit Draft" : "Add Draft"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={draft ? "Update Draft" : "Add Draft"} icon={Icon.Checkmark} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField id="title" title="Task" placeholder="New To-Do" defaultValue={draft?.title} autoFocus />
      <Form.TextArea
        id="notes"
        title="Notes"
        placeholder="Optional"
        info="Each line becomes a child bullet under the task."
        defaultValue={draft?.notes}
      />
      <Form.Dropdown id="project" title="Project" defaultValue={draft?.projectPath ?? INBOX}>
        <Form.Dropdown.Item value={INBOX} title="Inbox" icon={Icon.Tray} />
        {projects.map((p) => (
          <Form.Dropdown.Item
            key={p.relativePath}
            value={p.relativePath}
            title={p.title}
            icon={Icon.List}
            keywords={p.aliases}
          />
        ))}
      </Form.Dropdown>
      <Form.DatePicker id="when" title="When" type={Form.DatePicker.Type.Date} defaultValue={isoToDate(draft?.when)} />
      <Form.DatePicker
        id="due"
        title="Deadline"
        type={Form.DatePicker.Type.Date}
        defaultValue={isoToDate(draft?.due)}
      />
    </Form>
  );
}
