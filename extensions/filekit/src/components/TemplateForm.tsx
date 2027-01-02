import { Action, ActionPanel, Form, Icon, showHUD, useNavigation } from "@raycast/api";
import { useState } from "react";
import { raycastStorage } from "../lib/storage/kv";
import {
  createUserTemplateStore,
  MAX_TEMPLATE_BYTES,
  newTemplateId,
  upsertTemplate,
  validateTemplate,
} from "../lib/templates/custom";
import { CATEGORY_ORDER, type FileTemplate } from "../lib/templates/types";

interface Props {
  initial?: Partial<FileTemplate>;
  onSaved?: () => void;
}

export function TemplateForm({ initial, onSaved }: Props) {
  const { pop } = useNavigation();
  const [naming, setNaming] = useState<"extension" | "fixed">(initial?.fixedName ? "fixed" : "extension");
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});

  async function submit(values: {
    label: string;
    category: string;
    naming: string;
    extension: string;
    fixedName: string;
    content: string;
    executable: boolean;
    keywords: string;
  }) {
    const next: Record<string, string | undefined> = {};
    if (!values.label.trim()) next.label = "Give it a name";
    if (naming === "extension" && !/^[a-z0-9][a-z0-9_+-]{0,15}$/i.test(values.extension.trim().replace(/^\./, "")))
      next.extension = "Letters and digits, like astro";
    if (naming === "fixed" && !values.fixedName.trim()) next.fixedName = "Enter a filename, like .prettierrc";
    if (Buffer.byteLength(values.content) > MAX_TEMPLATE_BYTES) next.content = "Keep the content under 256 KB";
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;

    const candidate = validateTemplate({
      id: initial?.id ?? newTemplateId(),
      label: values.label,
      category: values.category,
      ...(naming === "extension"
        ? { extension: values.extension.trim().replace(/^\./, "").toLowerCase() }
        : { fixedName: values.fixedName.trim() }),
      content: values.content,
      executable: values.executable,
      keywords: values.keywords
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean),
    });
    if (!candidate || (naming === "fixed" && !candidate.fixedName)) {
      setErrors({ fixedName: "That isn't a valid filename" });
      return;
    }
    await createUserTemplateStore(raycastStorage).update((list) => upsertTemplate(list, candidate));
    onSaved?.();
    await showHUD(`Saved template “${candidate.label}”`);
    pop();
  }

  return (
    <Form
      navigationTitle={initial?.id ? "Edit Template" : "New Template"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Template" icon={Icon.Check} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="label"
        title="Name"
        defaultValue={initial?.label ?? ""}
        error={errors.label}
        placeholder="Astro Page"
      />
      <Form.Dropdown id="category" title="Category" defaultValue={initial?.category ?? "Custom"}>
        {CATEGORY_ORDER.map((c) => (
          <Form.Dropdown.Item key={c} value={c} title={c} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown
        id="naming"
        title="Filename"
        value={naming}
        onChange={(v) => setNaming(v as "extension" | "fixed")}
      >
        <Form.Dropdown.Item value="extension" title="Default name + extension" />
        <Form.Dropdown.Item value="fixed" title="Always the same name (like Dockerfile)" />
      </Form.Dropdown>
      {naming === "extension" ? (
        <Form.TextField
          id="extension"
          title="Extension"
          defaultValue={initial?.extension ?? ""}
          error={errors.extension}
          placeholder="astro"
        />
      ) : (
        <Form.TextField
          id="fixedName"
          title="Exact Filename"
          defaultValue={initial?.fixedName ?? ""}
          error={errors.fixedName}
          placeholder=".prettierrc"
        />
      )}
      <Form.TextArea
        placeholder="Content (optional)"
        id="content"
        title="Content"
        defaultValue={initial?.content ?? ""}
        error={errors.content}
        enableMarkdown={false}
        info="{{name}}, {{folder}}, {{date}} and {{year}} are filled in when the file is created."
      />
      <Form.Checkbox id="executable" label="Make the file executable" defaultValue={initial?.executable ?? false} />
      <Form.TextField
        id="keywords"
        title="Keywords"
        defaultValue={(initial?.keywords ?? []).join(", ")}
        placeholder="Comma-separated, for search"
      />
    </Form>
  );
}
