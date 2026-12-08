import { Action, ActionPanel, Form } from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";
import { useRef, useState, type ReactNode } from "react";
import { filterFiles, getSelectedFiles, PDF_EXTENSIONS } from "../lib/finder";
import { runRequests } from "../lib/run";
import type { ToolRequest } from "../lib/tools";

export interface ToolValues extends Form.Values {
  files: string[];
}

/** Messages by field id; a field without a message is valid. */
export type Problems = Record<string, string | undefined>;

interface ToolFormProps<Values extends ToolValues> {
  submitTitle: string;
  progressTitle: string;
  initialValues: Omit<Values, "files">;
  /** Extensions accepted for the current values; null when no file is needed */
  acceptedExtensions?: (values: Values) => string[] | null;
  /** Extensions taken from the Finder selection, when wider than the accepted ones */
  selectableExtensions?: string[];
  /** Values adapted once to the Finder selection */
  valuesForSelection?: (files: string[]) => Partial<Values>;
  /** Checks fields together, and only the fields shown for the current values */
  validate?: (values: Values) => Problems;
  buildRequests: (values: Values) => ToolRequest[];
  children: (form: ToolFormState<Values>) => ReactNode;
}

interface ToolFormState<Values extends ToolValues> {
  values: Values;
  item: <K extends keyof Values>(id: K) => Partial<Form.ItemProps<Values[K]>> & { id: string };
}

/** Form shared by the commands: files from Finder or the picker, options, then one run. */
export function ToolForm<Values extends ToolValues>(props: ToolFormProps<Values>) {
  const { acceptedExtensions = () => PDF_EXTENSIONS } = props;
  const [isRunning, setIsRunning] = useState(false);
  // State updates are asynchronous, so a ref blocks a second submit fired before the rerender.
  const running = useRef(false);

  const initialValues = { files: [], ...props.initialValues } as unknown as Values;

  function findProblems(values: Values): Problems {
    return { files: fileProblem(values.files, acceptedExtensions(values)), ...props.validate?.(values) };
  }

  const { handleSubmit, itemProps, setValue, values } = useForm<Values>({
    initialValues,
    validation: Object.fromEntries(
      Object.keys(initialValues).map((id) => [id, (value: unknown) => findProblems({ ...values, [id]: value })[id]]),
    ) as Parameters<typeof useForm<Values>>[0]["validation"],
    async onSubmit(submitted) {
      if (running.current) return;
      running.current = true;
      setIsRunning(true);
      try {
        // Raycast only submits the visible fields.
        const all = { ...values, ...submitted };
        await runRequests(props.progressTitle, props.buildRequests(all));
      } finally {
        running.current = false;
        setIsRunning(false);
      }
    },
  });

  const selectable = props.selectableExtensions ?? acceptedExtensions(initialValues) ?? [];
  const { isLoading } = usePromise((extensions: string[]) => getSelectedFiles(extensions), [selectable], {
    onData: (selected) => {
      // A file picked before Finder answers wins.
      setValue("files", (current: Values["files"]) => (current.length > 0 ? current : selected));
      for (const [id, value] of Object.entries(props.valuesForSelection?.(selected) ?? {})) setValue(id, value);
    },
  });

  const problems = findProblems(values);

  /** Hides an error as soon as any field fixes it: Raycast blocks the submission while an error is shown. */
  function item<K extends keyof Values>(id: K) {
    const fieldProps = itemProps[id];
    return { ...fieldProps, error: fieldProps.error ? problems[String(id)] : undefined };
  }

  return (
    <Form
      isLoading={isLoading || isRunning}
      actions={
        <ActionPanel>
          {!isLoading && !isRunning && <Action.SubmitForm title={props.submitTitle} onSubmit={handleSubmit} />}
        </ActionPanel>
      }
    >
      {acceptedExtensions(values) && (
        <Form.FilePicker title="Files" allowMultipleSelection canChooseDirectories={false} {...item("files")} />
      )}
      {props.children({ values, item })}
    </Form>
  );
}

function fileProblem(files: string[] = [], extensions: string[] | null): string | undefined {
  if (!extensions) return undefined;
  // Raycast shows about 22 characters of an error beside the field.
  const kind = extensions.length === 1 ? `${extensions[0].slice(1).toUpperCase()} file` : "file";
  if (files.length === 0) return `Choose a ${kind}`;
  if (filterFiles(files, extensions).length < files.length) return "Unsupported file type";
  return undefined;
}
