import { Action, ActionPanel, Form, useNavigation } from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";
import { client, perform } from "../lib/runtime";
import { expandHome } from "../lib/client";
import type { Space } from "../lib/model";

interface Values {
  name: string;
  folder: string;
  program: string;
  background: boolean;
}

export function CreateForm({
  space,
  onCreated,
  navigationTitle,
}: {
  space?: Space;
  onCreated?: () => void;
  navigationTitle?: string;
}) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<Values>({
    initialValues: { name: "", folder: space?.folder || "", program: "shell", background: false },
    validation: {
      name: FormValidation.Required,
      folder: (value) => {
        if (!space && !value?.trim()) return "Choose a project folder";
        if (value?.trim() && !value.trim().startsWith("/") && !/^~(\/|$)/.test(value.trim()))
          return "Use an absolute path or ~/folder";
      },
    },
    async onSubmit(values) {
      const ok = await perform(space ? "Creating tab" : "Creating space", () =>
        client().action(space ? "tab.new" : "space.new", {
          name: values.name.trim(),
          ...(values.folder.trim()
            ? { folder: space?.machine ? values.folder.trim() : expandHome(values.folder.trim()) }
            : {}),
          ...(space ? { space: space.id } : { machine: "" }),
          ...(values.program === "shell"
            ? {}
            : { argv: values.program === "codex" ? ["codex", "--no-daemon"] : [values.program] }),
          focus: !values.background,
        }),
      );
      if (ok) {
        onCreated?.();
        pop();
      }
    },
  });
  return (
    <Form
      navigationTitle={navigationTitle}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={space ? "Create Tab" : "Create Space"} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Name" placeholder={space ? "Review login" : "My project"} {...itemProps.name} />
      <Form.TextField
        title="Project Folder"
        placeholder="~/Projects/my-project"
        info={space?.machine ? `Path on ${space.machine}` : "Folder on this Mac"}
        {...itemProps.folder}
      />
      <Form.Dropdown title="Program" {...itemProps.program}>
        <Form.Dropdown.Item value="shell" title="Default Shell" />
        <Form.Dropdown.Item value="claude" title="Claude Code" />
        <Form.Dropdown.Item value="codex" title="Codex" />
        <Form.Dropdown.Item value="pi" title="pi" />
        <Form.Dropdown.Item value="omp" title="omp" />
      </Form.Dropdown>
      <Form.Checkbox label="Create in background" {...itemProps.background} />
    </Form>
  );
}
