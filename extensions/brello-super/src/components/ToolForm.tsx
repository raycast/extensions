import { Action, ActionPanel, Form, Icon, Toast, getSelectedFinderItems, showToast, useNavigation } from "@raycast/api";
import { useEffect, useMemo, useRef, useState } from "react";
import { outputFolder, problemOf, runTool } from "../lib/brello";
import { Field, fieldsFor } from "../lib/fields";
import { Arguments, McpTool, resultText } from "../lib/mcp";
import { ResultView } from "./ResultView";

type Value = string | string[] | boolean | undefined;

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

/** A form for one tool: its files and its options, as Brello Super describes them. */
export function ToolForm({ tool }: { tool: McpTool }) {
  const fields = useMemo(() => fieldsFor(tool.inputSchema.properties, tool.inputSchema.required), [tool]);
  const [values, setValues] = useState<Record<string, Value>>(() =>
    Object.fromEntries(fields.map((field) => [field.key, startValue(field)])),
  );
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [running, setRunning] = useState(false);
  const stopper = useRef<AbortController | undefined>(undefined);
  const { push } = useNavigation();
  const title = tool.title || tool.name;

  useEffect(() => {
    if (!fields.some((field) => field.kind === "files")) return;
    finderSelection().then((paths) => {
      if (paths.length > 0) setValues((current) => ({ ...current, files: paths }));
    });
    return () => stopper.current?.abort();
  }, [fields]);

  const set = (key: string, value: Value) => {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  function argumentsFrom(): Arguments | undefined {
    const args: Arguments = {};
    const problems: Record<string, string> = {};
    for (const field of fields) {
      const value = values[field.key];
      if (field.kind === "files") {
        const paths = (value as string[]) ?? [];
        if (field.required && paths.length === 0) problems[field.key] = "Choose at least one file";
        if (paths.length > 0) args[field.key] = paths;
      } else if (field.kind === "file") {
        const path = ((value as string[]) ?? [])[0];
        if (field.required && !path) problems[field.key] = "Choose a file";
        if (path) args[field.key] = path;
      } else if (field.kind === "toggle") {
        args[field.key] = Boolean(value);
      } else if (field.kind === "number") {
        const text = String(value ?? "").trim();
        if (!text) {
          if (field.required) problems[field.key] = "Enter a number";
          continue;
        }
        const number = Number(text);
        if (!Number.isFinite(number)) problems[field.key] = "Enter a number";
        else if (field.minimum !== undefined && number < field.minimum)
          problems[field.key] = `At least ${field.minimum}`;
        else if (field.maximum !== undefined && number > field.maximum)
          problems[field.key] = `At most ${field.maximum}`;
        else args[field.key] = number;
      } else {
        const text = String(value ?? "");
        if (field.required && !text.trim()) problems[field.key] = "Required";
        if (text.trim()) args[field.key] = text;
      }
    }
    setErrors(problems);
    if (Object.keys(problems).length > 0) return undefined;
    const folder = outputFolder();
    if (folder && tool.inputSchema.properties?.output_folder) args.output_folder = folder;
    return args;
  }

  async function submit() {
    const args = argumentsFrom();
    if (!args || running) return;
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
      navigationTitle={title}
      isLoading={running}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={`Run ${title}`} icon={Icon.Play} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description text={tool.description} />
      {fields.map((field) => {
        const common = {
          id: field.key,
          title: field.title,
          info: field.info,
          error: errors[field.key],
        };
        switch (field.kind) {
          case "files":
            return (
              <Form.FilePicker
                key={field.key}
                {...common}
                allowMultipleSelection
                canChooseDirectories
                value={values[field.key] as string[]}
                onChange={(paths) => set(field.key, paths)}
              />
            );
          case "file":
            return (
              <Form.FilePicker
                key={field.key}
                {...common}
                allowMultipleSelection={false}
                value={values[field.key] as string[]}
                onChange={(paths) => set(field.key, paths)}
              />
            );
          case "toggle":
            return (
              <Form.Checkbox
                key={field.key}
                {...common}
                label={field.placeholder ?? field.title}
                value={values[field.key] as boolean}
                onChange={(checked) => set(field.key, checked)}
              />
            );
          case "choice":
            return (
              <Form.Dropdown
                key={field.key}
                {...common}
                value={values[field.key] as string}
                onChange={(value) => set(field.key, value)}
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
                placeholder={field.placeholder}
                value={values[field.key] as string}
                onChange={(text) => set(field.key, text)}
              />
            );
          default:
            return (
              <Form.TextField
                key={field.key}
                {...common}
                placeholder={field.placeholder}
                value={values[field.key] as string}
                onChange={(text) => set(field.key, text)}
              />
            );
        }
      })}
    </Form>
  );
}
