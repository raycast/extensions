import { Action, ActionPanel, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { Fragment, useState } from "react";
import { FieldError, formBody, formValues, label, objectFields, readPath } from "./forms";
import { InputActions, InputFields } from "./fields";
import type { Field, Values } from "./types";

export function isCollection(field: Field): boolean {
  return field.kind === "json" && field.valueType === "array" && Boolean(field.items?.fields?.length);
}

function summary(item: Values): string {
  return (
    [
      item.name && typeof item.name === "string" ? item.name : readPath(item, "name.formatted_name"),
      item.title,
      item.phone_number,
      item.email,
      item.url,
      item.identifier,
      item.body_text,
      item.type,
      item.value,
    ]
      .filter((value): value is string => typeof value === "string" && value.length > 0)
      .slice(0, 2)
      .join(": ") || "Item"
  );
}

export function CollectionField({
  field,
  id,
  value,
  onChange,
  error,
}: {
  field: Field;
  id: string;
  value: unknown;
  onChange: (value: Values[]) => void;
  error?: string;
}) {
  const items = Array.isArray(value) ? (value as Values[]) : [];
  const title = label(field.name);
  if (field.name === "tags")
    return (
      <>
        <Form.Description
          title={title}
          text={error || (items.length ? "" : "Use Actions → Add Tag to add a name and value.")}
        />
        {items.map((item, index) => (
          <Fragment key={index}>
            <Form.Description title="Tag" text={String(index + 1)} />
            {(field.items?.fields ?? []).map((child) => (
              <Form.TextField
                key={child.name}
                id={`${id}.${index}.${child.name}`}
                title={label(child.name)}
                placeholder={child.name === "name" ? "campaign" : "welcome"}
                value={String(item[child.name] ?? "")}
                onChange={(text) =>
                  onChange(items.map((old, i) => (i === index ? { ...old, [child.name]: text } : old)))
                }
              />
            ))}
          </Fragment>
        ))}
      </>
    );
  return (
    <Form.Description
      title={title}
      text={
        error ||
        (items.length
          ? items.map((item, index) => `${index + 1}. ${summary(item)}`).join("\n")
          : `No ${title.toLowerCase()}. Add items in Actions → Edit ${label(id.replaceAll(".", " "))}.`)
      }
    />
  );
}

export function CollectionAction({
  field,
  id,
  value,
  onChange,
}: {
  field: Field;
  id: string;
  value: unknown;
  onChange: (value: Values[]) => void;
}) {
  if (field.name === "tags") {
    const items = Array.isArray(value) ? (value as Values[]) : [];
    return (
      <ActionPanel.Section title="Tags">
        {(field.maxItems === undefined || items.length < field.maxItems) && (
          <Action
            title="Add Tag"
            icon={Icon.Plus}
            shortcut={{
              macOS: { modifiers: ["cmd"], key: "t" },
              Windows: { modifiers: ["ctrl"], key: "t" },
            }}
            onAction={() => onChange([...items, {}])}
          />
        )}
        {items.map((_, index) => (
          <Action
            key={index}
            title={`Remove Tag ${index + 1}`}
            icon={Icon.Minus}
            onAction={() => onChange(items.filter((_, i) => i !== index))}
          />
        ))}
      </ActionPanel.Section>
    );
  }
  return (
    <Action.Push
      title={`Edit ${label(id.replaceAll(".", " "))}`}
      icon={Icon.List}
      target={
        <CollectionEditor field={field} initial={Array.isArray(value) ? (value as Values[]) : []} onChange={onChange} />
      }
    />
  );
}

function CollectionEditor({
  field,
  initial,
  onChange,
}: {
  field: Field;
  initial: Values[];
  onChange: (items: Values[]) => void;
}) {
  const [items, setItems] = useState(initial);
  const { pop } = useNavigation();
  function update(next: Values[]) {
    setItems(next);
    onChange(next);
  }
  const add = (field.maxItems === undefined || items.length < field.maxItems) && (
    <Action.Push
      title="Add Item"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={
        <ItemEditor
          schema={field.items!}
          title={`Add ${label(field.name)}`}
          onSave={(item) => update([...items, item])}
        />
      }
    />
  );
  return (
    <List navigationTitle={label(field.name)} searchBarPlaceholder={`Search ${label(field.name).toLowerCase()}`}>
      <List.EmptyView
        icon={Icon.List}
        title={`No ${label(field.name)}`}
        description="Add an item to include it in your message."
        actions={
          <ActionPanel>
            {add}
            <Action title="Done" icon={Icon.Check} onAction={pop} />
          </ActionPanel>
        }
      />
      {items.map((item, index) => (
        <List.Item
          key={index}
          title={summary(item)}
          icon={Icon.Document}
          actions={
            <ActionPanel>
              <Action.Push
                title="Edit Item"
                icon={Icon.Pencil}
                shortcut={Keyboard.Shortcut.Common.Edit}
                target={
                  <ItemEditor
                    schema={field.items!}
                    initial={item}
                    title={`Edit ${label(field.name)}`}
                    onSave={(next) => update(items.map((old, i) => (i === index ? next : old)))}
                  />
                }
              />
              {add}
              <Action title="Done" icon={Icon.Check} onAction={pop} />
              <ActionPanel.Section>
                <Action
                  title="Remove Item"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => update(items.filter((_, i) => i !== index))}
                />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function ItemEditor({
  schema,
  title,
  initial = {},
  onSave,
}: {
  schema: Field;
  title: string;
  initial?: Values;
  onSave: (value: Values) => void;
}) {
  const [values, setValues] = useState(() => formValues(schema.fields ?? [], initial));
  const fields = objectFields(schema, values);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { pop } = useNavigation();
  return (
    <Form
      navigationTitle={title}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Item"
            icon={Icon.Check}
            onSubmit={() => {
              try {
                onSave(formBody(fields, values));
                pop();
              } catch (error) {
                if (error instanceof FieldError) setErrors({ [error.field]: error.message });
                else throw error;
              }
            }}
          />
          <InputActions fields={fields} values={values} setValues={setValues} />
        </ActionPanel>
      }
    >
      <InputFields
        fields={[...fields].sort((a, b) => Number(b.required) - Number(a.required))}
        values={values}
        setValues={(next) => {
          setValues(next);
          setErrors({});
        }}
        errors={errors}
      />
    </Form>
  );
}
