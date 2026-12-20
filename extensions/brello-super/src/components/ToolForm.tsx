import { Action, ActionPanel, Form, Icon, Toast, getSelectedFinderItems, showToast, useNavigation } from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import { outputFolder, problemOf, runTool } from "../lib/brello";
import { Field, fieldsFor } from "../lib/fields";
import { Arguments, McpTool, resultText } from "../lib/mcp";
import { ResultView } from "./ResultView";

type Value = string | string[] | boolean | undefined;
type Check = ((value: Value) => string | undefined) | FormValidation;

function startValue(field: Field): Value {
  if (field.kind === "files" || field.kind === "file") return [];
  if (field.kind === "toggle") return field.defaultValue === true;
  if (field.defaultValue === undefined) return field.kind === "choice" ? field.options?.[0]?.value : "";
  return String(field.defaultValue);
}

/** The files selected in Finder, or none when Finder isn't showing any. */
async function finderSelection(): Promise<string[]> {
  try {
    return (await getSelectedFinderItems()).map((item) => item.path);
  } catch {
    return [];
  }
}

/** What a field must hold before the tool can run: checked on blur, on edit and on submit. */
function checkFor(field: Field): Check | undefined {
  switch (field.kind) {
    case "files":
      return field.required
        ? (value) => ((value as string[] | undefined)?.length ? undefined : "Choose at least one file")
        : undefined;
    case "file":
      return field.required
        ? (value) => ((value as string[] | undefined)?.[0] ? undefined : "Choose a file")
        : undefined;
    case "number":
      return (value) => {
        const text = String(value ?? "").trim();
        if (!text) return field.required ? "Enter a number" : undefined;
        const number = Number(text);
        if (!Number.isFinite(number)) return "Enter a number";
        if (field.minimum !== undefined && number < field.minimum) return `At least ${field.minimum}`;
        if (field.maximum !== undefined && number > field.maximum) return `At most ${field.maximum}`;
        return undefined;
      };
    case "text":
    case "longText":
      return field.required ? FormValidation.Required : undefined;
    default:
      return undefined;
  }
}

/**
 * A form for one tool: its files and its options, as Brello Super describes them.
 * `navigationTitle` is given only when the form is pushed; a command's own form keeps Raycast's command title.
 */
export function ToolForm({ tool, navigationTitle }: { tool: McpTool; navigationTitle?: string }) {
  const fields = useMemo(() => fieldsFor(tool.inputSchema.properties, tool.inputSchema.required), [tool]);
  const [running, setRunning] = useState(false);
  const stopper = useRef<AbortController | undefined>(undefined);
  const { push } = useNavigation();
  const title = tool.title || tool.name;

  const { handleSubmit, itemProps, setValue } = useForm<Record<string, Value>>({
    initialValues: Object.fromEntries(fields.map((field) => [field.key, startValue(field)])),
    validation: Object.fromEntries(
      fields.flatMap((field) => {
        const check = checkFor(field);
        return check ? [[field.key, check]] : [];
      }),
    ),
    onSubmit: (values) => submit(argumentsFrom(values)),
  });

  // Work still running stops when the form goes away, whatever its fields.
  useEffect(() => {
    return () => stopper.current?.abort();
  }, []);

  useEffect(() => {
    if (!fields.some((field) => field.kind === "files")) return;
    finderSelection().then((paths) => {
      if (paths.length > 0) setValue("files", paths);
    });
  }, [fields]);

  /** The tool's arguments from values that have passed their checks. */
  function argumentsFrom(values: Record<string, Value>): Arguments {
    const args: Arguments = {};
    for (const field of fields) {
      const value = values[field.key];
      if (field.kind === "files") {
        const paths = (value as string[] | undefined) ?? [];
        if (paths.length > 0) args[field.key] = paths;
      } else if (field.kind === "file") {
        const path = ((value as string[] | undefined) ?? [])[0];
        if (path) args[field.key] = path;
      } else if (field.kind === "toggle") {
        args[field.key] = Boolean(value);
      } else if (field.kind === "number") {
        const text = String(value ?? "").trim();
        if (text) args[field.key] = Number(text);
      } else {
        const text = String(value ?? "");
        if (text.trim()) args[field.key] = text;
      }
    }
    const folder = outputFolder();
    if (folder && tool.inputSchema.properties?.output_folder) args.output_folder = folder;
    return args;
  }

  async function submit(args: Arguments) {
    if (running) return;
    setRunning(true);
    stopper.current = new AbortController();
    const toast = await showToast({ style: Toast.Style.Animated, title: `${title}…` });
    try {
      const result = await runTool(
        tool.name,
        args,
        (fraction, message) => {
          toast.title = `${title} ${Math.round(Math.min(Math.max(fraction, 0), 1) * 100)}%`;
          if (message) toast.message = message;
        },
        stopper.current.signal,
      );
      if (result.isError) {
        toast.style = Toast.Style.Failure;
        toast.title = `${title} didn't work`;
        toast.message = resultText(result).split("\n").slice(-1)[0];
      } else {
        toast.style = Toast.Style.Success;
        toast.title = `${title}: done`;
        toast.message = undefined;
      }
      push(<ResultView title={title} result={result} />);
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = `${title} didn't work`;
      toast.message = problemOf(error).message;
    } finally {
      setRunning(false);
    }
  }

  return (
    <Form
      navigationTitle={navigationTitle}
      isLoading={running}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={`Run ${title}`} icon={Icon.Play} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text={tool.description} />
      {fields.map((field) => {
        const common = { title: field.title, info: field.info };
        switch (field.kind) {
          case "files":
            return (
              <Form.FilePicker
                key={field.key}
                {...common}
                {...(itemProps[field.key] as Form.ItemProps<string[]> & { id: string })}
                allowMultipleSelection
                canChooseDirectories
              />
            );
          case "file":
            return (
              <Form.FilePicker
                key={field.key}
                {...common}
                {...(itemProps[field.key] as Form.ItemProps<string[]> & { id: string })}
                allowMultipleSelection={false}
              />
            );
          case "toggle":
            return (
              <Form.Checkbox
                key={field.key}
                {...common}
                {...(itemProps[field.key] as Form.ItemProps<boolean> & { id: string })}
                label={field.placeholder ?? field.title}
              />
            );
          case "choice":
            return (
              <Form.Dropdown
                key={field.key}
                {...common}
                {...(itemProps[field.key] as Form.ItemProps<string> & { id: string })}
              >
                {field.options?.map((option) => (
                  <Form.Dropdown.Item key={option.value} value={option.value} title={option.title} />
                ))}
              </Form.Dropdown>
            );
          case "longText":
            return (
              <Form.TextArea
                key={field.key}
                {...common}
                {...(itemProps[field.key] as Form.ItemProps<string> & { id: string })}
                placeholder={field.placeholder}
              />
            );
          default:
            return (
              <Form.TextField
                key={field.key}
                {...common}
                {...(itemProps[field.key] as Form.ItemProps<string> & { id: string })}
                placeholder={field.placeholder}
              />
            );
        }
      })}
    </Form>
  );
}
