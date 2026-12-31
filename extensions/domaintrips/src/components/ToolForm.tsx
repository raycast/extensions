import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useState } from "react";
import { ToolField, ToolInfo } from "../lib/api";
import { label } from "../lib/format";
import ToolResult from "./ToolResult";

function placeholder(field: ToolField): string | undefined {
  const example = Array.isArray(field.example) ? field.example.join(",") : field.example;
  if (example === undefined || example === null || typeof example === "object") return undefined;
  return String(example).replace(/example\.(com|org|net)/g, "github.com");
}

function info(field: ToolField): string | undefined {
  const parts = [field.description, field.type === "array" ? "Separate values with commas." : undefined];
  const text = parts.filter(Boolean).join(" ");
  return text || undefined;
}

function targetOf(body: Record<string, unknown>): string {
  for (const key of ["domain", "host", "url", "query", "value", "name", "domains", "keywords"]) {
    const value = body[key];
    if (value !== undefined) return Array.isArray(value) ? value.join(", ") : String(value);
  }
  return Object.values(body).map(String)[0] ?? "";
}

export default function ToolForm({ tool }: { tool: ToolInfo }) {
  const { push } = useNavigation();
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});

  function clearError(name: string) {
    if (errors[name]) setErrors({ ...errors, [name]: undefined });
  }

  function submit(values: Record<string, unknown>) {
    const body: Record<string, unknown> = {};
    const found: Record<string, string> = {};

    for (const field of tool.fields) {
      const raw = values[field.name];
      if (field.type === "boolean") {
        if (raw === true) body[field.name] = true;
        continue;
      }
      const text = typeof raw === "string" ? raw.trim() : "";
      if (!text) {
        if (field.required) found[field.name] = "Required";
        continue;
      }
      if (field.type === "integer" || field.type === "number") {
        const number = Number(text);
        if (!Number.isFinite(number) || (field.type === "integer" && !Number.isInteger(number))) {
          found[field.name] = "Enter a number";
          continue;
        }
        body[field.name] = number;
        continue;
      }
      if (field.type === "array") {
        const items = text
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean);
        if (field.itemType === "integer" && items.some((item) => !Number.isInteger(Number(item)))) {
          found[field.name] = "Enter whole numbers separated by commas";
          continue;
        }
        body[field.name] = field.itemType === "integer" ? items.map(Number) : items;
        continue;
      }
      body[field.name] = text;
    }

    if (Object.keys(found).length) {
      setErrors(found);
      return;
    }
    push(<ToolResult slug={tool.slug} title={tool.name} target={targetOf(body)} body={body} />);
  }

  return (
    <Form
      navigationTitle={tool.name}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Run Tool" icon={Icon.Play} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description text={tool.cost ? `${tool.description}\n\nCost: ${tool.cost}.` : tool.description} />
      {tool.fields.map((field) => {
        const title = label(field.name) + (field.required ? "" : " (optional)");
        if (field.type === "boolean") {
          return <Form.Checkbox key={field.name} id={field.name} label={title} info={info(field)} />;
        }
        if (field.options?.length) {
          return (
            <Form.Dropdown
              key={field.name}
              id={field.name}
              title={title}
              info={info(field)}
              defaultValue={field.required ? field.options[0] : ""}
            >
              {!field.required && <Form.Dropdown.Item value="" title="Default" />}
              {field.options.map((option) => (
                <Form.Dropdown.Item key={option} value={option} title={option} />
              ))}
            </Form.Dropdown>
          );
        }
        return (
          <Form.TextField
            key={field.name}
            id={field.name}
            title={title}
            placeholder={placeholder(field)}
            info={info(field)}
            error={errors[field.name]}
            onChange={() => clearError(field.name)}
          />
        );
      })}
    </Form>
  );
}
