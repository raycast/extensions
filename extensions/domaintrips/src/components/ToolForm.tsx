import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { ToolField, ToolInfo } from "../lib/api";
import { label } from "../lib/format";
import ToolResult from "./ToolResult";

type Values = Record<string, string | boolean>;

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

function listOf(text: string): string[] {
  return text
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function validate(field: ToolField, value: string | boolean | undefined): string | undefined {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return field.required ? "Required" : undefined;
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
    const raw = values[field.name];
    if (field.type === "boolean") {
      body[field.name] = raw === true;
      continue;
    }
    const text = typeof raw === "string" ? raw.trim() : "";
    if (!text) continue;
    if (field.type === "integer" || field.type === "number") body[field.name] = Number(text);
    else if (field.type === "array")
      body[field.name] = field.itemType === "integer" ? listOf(text).map(Number) : listOf(text);
    else body[field.name] = text;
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
      tool.fields.map((field) => [
        field.name,
        field.type === "boolean" ? false : field.required && field.options?.length ? field.options[0] : "",
      ]),
    ),
    validation: Object.fromEntries(
      tool.fields
        .filter((field) => field.type !== "boolean")
        .map((field) => [field.name, (value?: string | boolean) => validate(field, value)]),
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
        if (field.type === "boolean") {
          return (
            <Form.Checkbox
              key={field.name}
              label={title}
              info={info(field)}
              {...(itemProps[field.name] as Form.ItemProps<boolean>)}
            />
          );
        }
        if (field.options?.length) {
          return (
            <Form.Dropdown
              key={field.name}
              title={title}
              info={info(field)}
              {...(itemProps[field.name] as Form.ItemProps<string>)}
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
            title={title}
            placeholder={placeholder(field)}
            info={info(field)}
            {...(itemProps[field.name] as Form.ItemProps<string>)}
          />
        );
      })}
    </Form>
  );
}
