import { Action, ActionPanel, Form, Icon } from "@raycast/api";
import { Fragment, useState } from "react";
import type { Field, MapEntry, Values } from "./types";
import { formBody, label } from "./forms";

export function MapField({
  field,
  value,
  onChange,
  id,
  title,
  info,
  error,
}: {
  field: Field;
  value: unknown;
  onChange: (value: unknown) => void;
  id: string;
  title: string;
  info?: string;
  error?: string;
}) {
  const [modeError, setModeError] = useState<string>();
  const json = typeof value === "string";
  const entries = Array.isArray(value) ? (value as MapEntry[]) : [];
  return (
    <>
      <Form.Description
        title={title}
        text={error || modeError || (json ? "" : `Use Add ${title} in Actions to add a name and value.`)}
      />
      <Form.Checkbox
        id={id + ".json"}
        label="Use JSON for structured values"
        value={json}
        onChange={(next) => {
          try {
            const result = formBody([{ ...field, name: "value" }], { value })["value"] as Values | undefined;
            if (next) onChange(result ? JSON.stringify(result, null, 2) : "");
            else {
              if (result && Object.values(result).some((item) => typeof item !== "string"))
                throw new Error("Keep JSON mode for numbers, booleans, arrays or nested objects.");
              onChange(
                Object.entries(result ?? {}).map(([key, value]) => ({
                  key,
                  value: String(value),
                })),
              );
            }
            setModeError(undefined);
          } catch (error) {
            setModeError(error instanceof Error ? error.message : "Check the values.");
          }
        }}
      />
      {json ? (
        <Form.TextArea
          id={id}
          title={title}
          info={info}
          error={error}
          value={value}
          onChange={onChange}
          placeholder="JSON object"
        />
      ) : (
        entries.map((entry, index) => (
          <Fragment key={index}>
            <Form.Separator />
            <Form.Description title={title} text={`Entry ${index + 1}`} />
            <Form.TextField
              id={`${id}.${index}.key`}
              title="Name"
              placeholder="Name"
              value={entry.key}
              onChange={(key) => onChange(entries.map((item, i) => (i === index ? { ...item, key } : item)))}
            />
            <Form.TextArea
              id={`${id}.${index}.value`}
              title="Value"
              placeholder="Value"
              info={info}
              value={entry.value}
              onChange={(value) => onChange(entries.map((item, i) => (i === index ? { ...item, value } : item)))}
            />
          </Fragment>
        ))
      )}
    </>
  );
}

export function MapActions({
  fields,
  values,
  setValues,
  prefix = "",
}: {
  fields: Field[];
  values: Values;
  setValues: (values: Values) => void;
  prefix?: string;
}) {
  return (
    <>
      {fields.map((field) => {
        const id = prefix + field.name;
        if (field.kind === "object")
          return (
            <MapActions key={id} fields={field.fields ?? []} values={values} setValues={setValues} prefix={id + "."} />
          );
        if (field.kind !== "map" || typeof values[id] === "string") return null;
        const entries = (values[id] as MapEntry[]) ?? [];
        const title = label(id.replaceAll(".", " "));
        return (
          <ActionPanel.Section key={id} title={title}>
            {(field.maxProperties === undefined || entries.length < field.maxProperties) && (
              <Action
                title={`Add ${title}`}
                icon={Icon.Plus}
                onAction={() =>
                  setValues({
                    ...values,
                    [id]: [...entries, { key: "", value: "" }],
                  })
                }
              />
            )}
            {entries.length > 0 && (
              <Action
                title={`Remove Last ${title}`}
                icon={Icon.Minus}
                onAction={() => setValues({ ...values, [id]: entries.slice(0, -1) })}
              />
            )}
          </ActionPanel.Section>
        );
      })}
    </>
  );
}
