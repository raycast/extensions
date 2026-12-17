import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { basename } from "node:path";
import { useState } from "react";
import { createProject, readShell, startSession } from "./botd.ts";
import { useShell } from "./live.ts";
import type { ThreadSummary } from "./protocol/types.ts";
import { ErrorView, SessionView, run } from "./views.tsx";

const NEW = "new";

type Values = { project: string; folder: string[]; title: string; text: string };

export default function NewSession() {
  const { data: shell, error } = useShell();
  const { push } = useNavigation();
  const [project, setProject] = useState<string>();
  if (error && !shell) return <ErrorView error={error} />;
  const projects = shell?.projects ?? [];
  const choice = project ?? projects[0]?.id ?? NEW;

  const submit = async (values: Values) => {
    let session: ThreadSummary | undefined;
    const ok = await run(
      "Starting session",
      async (c) => {
        let id = values.project;
        if (id === NEW) {
          const root = values.folder[0];
          if (!root) throw new Error("Pick a folder for the new project.");
          id = projects.find((p) => p.root === root)?.id ?? (await createProject(c, root, basename(root)));
        }
        const title = values.title.trim() || values.text.trim().split("\n")[0].slice(0, 60);
        const { thread } = await startSession(c, { project: id, title, text: values.text });
        session = (await readShell(c)).threads.find((t) => t.id === thread);
      },
      "Session started",
    );
    if (ok && session) push(<SessionView session={session} />);
  };

  return (
    <Form
      isLoading={!shell}
      actions={
        <ActionPanel>
          <Action.SubmitForm icon={Icon.Play} title="Start Session" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="project" title="Project" value={choice} onChange={setProject}>
        {projects.map((p) => (
          <Form.Dropdown.Item key={p.id} value={p.id} title={p.title} keywords={[p.root]} />
        ))}
        <Form.Dropdown.Item value={NEW} title="New project from a folder…" icon={Icon.Folder} />
      </Form.Dropdown>
      {choice === NEW && (
        <Form.FilePicker
          id="folder"
          title="Folder"
          allowMultipleSelection={false}
          canChooseDirectories
          canChooseFiles={false}
        />
      )}
      <Form.TextField id="title" title="Title" placeholder="From the first line of the message" />
      <Form.TextArea id="text" title="Message" placeholder="What should the session do?" />
    </Form>
  );
}
