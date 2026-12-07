import { Action, ActionPanel, Form, List, closeMainWindow, showHUD } from "@raycast/api";
import { useState } from "react";
import { glyph, objectIcon } from "./icons";
import { InputBar } from "./input-bar";
import { failToast } from "./errors";
import { openApp, standards } from "./lib";
import { LoadError } from "./load-error";
import { Attribute, StandardsObject, creationFields, useObjects } from "./objects";
import { ask } from "./record-item";

function placeholderOf(field: Attribute, object: StandardsObject) {
  if (field.type === "email") return "name@example.com";
  if (field.type === "url") return "https://example.com";
  return `${field.label || field.name} of the new ${object.label}`;
}

function PageForm({ object }: { object: StandardsObject }) {
  const [isLoading, setLoading] = useState(false);
  const fields = creationFields(object);

  async function create(values: Record<string, string>) {
    if (isLoading) return;
    setLoading(true);
    try {
      const data = Object.fromEntries(Object.entries(values).filter(([, v]) => v.trim()));
      const record = await standards().records.create({
        objectName: object.name,
        data,
        options: { allowDraft: true },
      });
      await closeMainWindow();
      await openApp(`/~/${object.name}/${record.id}`);
      await showHUD("Page created");
    } catch (e) {
      await failToast("Could not create the page", e);
      setLoading(false);
    }
  }

  if (fields.length === 1) {
    const [field] = fields;
    return (
      <InputBar
        navigationTitle={`New ${object.label}`}
        placeholder={`${field.label || field.name} of the new ${object.label}…`}
        icon={object.icon ?? "file-plus"}
        color={object.color ?? "ochre"}
        title={`New ${object.label}`}
        hint={`Type its ${field.label || field.name}, then press Enter`}
        actionTitle="Create Page"
        onSubmit={(value) => create({ [field.name]: value })}
      />
    );
  }

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={`New ${object.label}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Page" icon={glyph("plus")} onSubmit={create} />
        </ActionPanel>
      }
    >
      {fields.length === 0 ? (
        <Form.Description text="Press ⌘↵ to create an empty page and fill it in Standards." />
      ) : null}
      {fields.map((f) => (
        <Form.TextField key={f.name} id={f.name} title={f.label || f.name} placeholder={placeholderOf(f, object)} />
      ))}
    </Form>
  );
}

/** An artifact is only ever made by the AI: ask for the brief and open the conversation. */
function ArtifactPrompt() {
  return (
    <InputBar
      navigationTitle="New Artifact"
      placeholder="Describe the artifact you want…"
      icon="layers-three"
      color="terra"
      title="New Artifact"
      hint="Describe it, then press Enter: the AI builds it"
      actionTitle="Create with AI"
      onSubmit={(brief) => ask(`Create an artifact for me. Here is what I want: ${brief}`)}
    />
  );
}

export default function Command() {
  const { data, isLoading, error, revalidate } = useObjects();
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Which object? Type or select…">
      {error ? <LoadError error={error} retry={revalidate} /> : null}
      {(data ?? []).map((o) => (
        <List.Item
          key={o.name}
          icon={objectIcon(o.name, o)}
          title={o.label || o.name}
          subtitle={o.description}
          keywords={[o.name, o.pluralLabel ?? ""]}
          actions={
            <ActionPanel>
              <Action.Push
                title={`New ${o.label}`}
                icon={glyph("plus")}
                target={o.name === "artifact" ? <ArtifactPrompt /> : <PageForm object={o} />}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
