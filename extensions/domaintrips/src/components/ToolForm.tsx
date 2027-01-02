import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { ToolField, ToolInfo } from "../lib/api";
import { label } from "../lib/format";
import { checkPort, checkUrl } from "../lib/input";
import ToolResult from "./ToolResult";

type Values = Record<string, string>;

const BOOLEAN_OPTIONS = [
  { value: "false", title: "No" },
  { value: "true", title: "Yes" },
];

function placeholder(field: ToolField): string | undefined {
  const example = Array.isArray(field.example) ? field.example.join(",") : field.example;
  if (example === undefined || example === null || typeof example === "object") return undefined;
  return String(example).replace(/example\.(com|org|net)/g, "github.com");
}

function optionsOf(field: ToolField): { value: string; title: string }[] {
  if (field.type === "boolean") return BOOLEAN_OPTIONS;
  return (field.options ?? []).map((option) => ({ value: option, title: option }));
}

function info(field: ToolField): string | undefined {
  const parts = [field.description, field.type === "array" ? "Separate values with commas." : undefined];
  const text = parts.filter(Boolean).join(" ");
  return text || undefined;
}

function listOf(text: string): string[] {
  return text
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function validate(field: ToolField, value: string | undefined): string | undefined {
  const text = value?.trim() ?? "";
  if (!text) return field.required ? "Required" : undefined;
  if (field.name === "url") {
    const url = checkUrl(text, { keepFragment: true });
    if (!url.ok) return url.error;
  }
  if (field.name === "port") {
    const port = checkPort(Number(text));
    if (!port.ok) return port.error;
  }
  if (field.type === "integer" && !Number.isInteger(Number(text))) return "Enter a whole number";
  if (field.type === "number" && !Number.isFinite(Number(text))) return "Enter a number";
  if (field.itemType === "integer" && listOf(text).some((item) => !Number.isInteger(Number(item)))) {
    return "Enter whole numbers separated by commas";
  }
  return undefined;
}

function toBody(tool: ToolInfo, values: Values): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const field of tool.fields) {
    const text = values[field.name]?.trim() ?? "";
    if (!text) continue;
    if (field.type === "boolean") body[field.name] = text === "true";
    else if (field.type === "integer" || field.type === "number") body[field.name] = Number(text);
    else if (field.type === "array")
      body[field.name] = field.itemType === "integer" ? listOf(text).map(Number) : listOf(text);
    else if (field.name === "url") {
      // Kept: browser tools such as screenshots need the #route of a single-page app.
      const url = checkUrl(text, { keepFragment: true });
      body[field.name] = url.ok ? url.value : text;
    } else body[field.name] = text;
  }
  return body;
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
  const { handleSubmit, itemProps } = useForm<Values>({
    initialValues: Object.fromEntries(
      tool.fields.map((field) => [field.name, field.required ? (optionsOf(field)[0]?.value ?? "") : ""]),
    ),
    validation: Object.fromEntries(
      tool.fields.map((field) => [field.name, (value?: string) => validate(field, value)]),
    ),
    onSubmit(values) {
      const body = toBody(tool, values);
      push(<ToolResult slug={tool.slug} title={tool.name} target={targetOf(body)} body={body} nested />);
    },
  });

  return (
    <Form
      navigationTitle={tool.name}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Run Tool" icon={Icon.Play} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text={tool.cost ? `${tool.description}\n\nCost: ${tool.cost}.` : tool.description} />
      {tool.fields.map((field) => {
        const title = label(field.name) + (field.required ? "" : " (optional)");
        const options = optionsOf(field);
        if (options.length) {
          return (
            <Form.Dropdown key={field.name} title={title} info={info(field)} {...itemProps[field.name]}>
              {!field.required && <Form.Dropdown.Item value="" title="Default" />}
              {options.map((option) => (
                <Form.Dropdown.Item key={option.value} value={option.value} title={option.title} />
              ))}
            </Form.Dropdown>
          );
        }
        return (
          <Form.TextField
            key={field.name}
            title={title}
            placeholder={placeholder(field)}
            info={info(field)}
            {...itemProps[field.name]}
          />
        );
      })}
    </Form>
  );
}
