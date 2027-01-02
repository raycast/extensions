import { Action, ActionPanel, Color, Form, Icon, Keyboard, List, showToast, Toast, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { allRules } from "../lib/actions/workflow-flows";
import type { PathFormat } from "../lib/actions/paths";
import { DEFAULT_RULES, type CaseMode } from "../lib/rename/plan";
import { useUserTemplates } from "../hooks/useUserTemplates";
import { getPrefs } from "../lib/prefs";
import { raycastStorage } from "../lib/storage/kv";
import { allTemplates, defaultNameFor } from "../lib/templates/registry";
import { CATEGORY_ORDER } from "../lib/templates/types";
import { templateIcon } from "./icons";
import { WORKFLOW_CONVERSIONS } from "../lib/workflows/catalog";
import { checkWorkflow } from "../lib/workflows/check";
import {
  createWorkflowStore,
  describeStep,
  isValidCreateName,
  SYNC_MODE_LABELS,
  validateStep,
} from "../lib/workflows/engine";
import type { SyncMode } from "../lib/sync/plan";
import {
  type ErrorPolicy,
  MAX_CREATE_CONTENT,
  MAX_STEPS,
  type StepType,
  type Workflow,
  type WorkflowInput,
  type WorkflowStep,
} from "../lib/workflows/types";
import { FilterFields, filterFromValues, type FilterValues } from "./FilterFields";

const store = () => createWorkflowStore(raycastStorage);

async function saveWorkflow(workflow: Workflow) {
  await store().update((list) =>
    list.some((w) => w.id === workflow.id)
      ? list.map((w) => (w.id === workflow.id ? workflow : w))
      : [...list, workflow],
  );
}

const STEP_TYPES: { value: StepType; title: string; icon: Icon }[] = [
  { value: "filter", title: "Keep Only Matching Files", icon: Icon.Filter },
  { value: "convert", title: "Convert or Process", icon: Icon.Switch },
  { value: "rename", title: "Rename", icon: Icon.Pencil },
  { value: "organize", title: "Organize with a Rule", icon: Icon.Folder },
  { value: "compress", title: "Compress to Zip", icon: Icon.Box },
  { value: "copy", title: "Copy to Folder", icon: Icon.CopyClipboard },
  { value: "move", title: "Move to Folder", icon: Icon.ArrowRight },
  { value: "sync", title: "Sync Folders", icon: Icon.Repeat },
  { value: "createFile", title: "Create File", icon: Icon.NewDocument },
  { value: "formatData", title: "Format JSON, YAML and XML", icon: Icon.CodeBlock },
  { value: "checksum", title: "Write SHA256SUMS", icon: Icon.CheckList },
  { value: "tree", title: "Write TREE.md", icon: Icon.List },
  { value: "copyPaths", title: "Copy Result Paths", icon: Icon.Clipboard },
  { value: "review", title: "Move to Review Folder", icon: Icon.Tray },
  { value: "trash", title: "Move to Trash", icon: Icon.Trash },
];

type StepValues = FilterValues & {
  type: StepType;
  conversion: string;
  maxDimension: string;
  parallel: boolean;
  find: string;
  replace: string;
  useRegex: boolean;
  template: string;
  start: string;
  pad: string;
  caseMode: string;
  prefix: string;
  suffix: string;
  destination: string;
  syncMode: string;
  fileName: string;
  fileContent: string;
  fileFrom: string;
  archiveName: string;
  ruleId: string;
  format: string;
  onError: ErrorPolicy;
  conditional: boolean;
};

export function StepForm({
  initial,
  onSubmit,
}: {
  initial?: WorkflowStep;
  onSubmit: (step: WorkflowStep) => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [type, setType] = useState<StepType>(initial?.type ?? "convert");
  const [conversion, setConversion] = useState(initial?.type === "convert" ? initial.conversionId : "image:resize");
  const [fileFrom, setFileFrom] = useState(
    initial?.type === "createFile" && initial.from === "clipboard" ? "clipboard" : "text",
  );
  const [fileName, setFileName] = useState(initial?.type === "createFile" ? initial.name : "");
  const [fileContent, setFileContent] = useState(initial?.type === "createFile" ? (initial.content ?? "") : "");
  const prefs = useMemo(getPrefs, []);
  const user = useUserTemplates();
  const templates = useMemo(
    () => allTemplates(prefs.customExtensions, user.templates),
    [prefs.customExtensions, user.templates],
  );
  /** Copies a file template into the step, so the workflow doesn't depend on the template staying around. */
  const applyTemplate = (id: string) => {
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    setFileName(defaultNameFor(t, prefs.defaultFileName));
    setFileContent(t.content);
  };
  const [conditional, setConditional] = useState(Boolean(initial?.when));
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const rules = usePromise(allRules, [], { onError: () => undefined });
  const r = initial?.type === "rename" ? initial.rules : DEFAULT_RULES;

  async function submit(v: StepValues) {
    const next: Record<string, string | undefined> = {};
    let when;
    if (conditional && type !== "filter") {
      const parsed = filterFromValues(v);
      if (!parsed.ok) Object.assign(next, parsed.errors);
      else when = parsed.filter;
    }
    let step: WorkflowStep | undefined;
    const common = {
      ...(when && Object.keys(when).length ? { when } : {}),
      ...(v.onError && v.onError !== "stop" ? { onError: v.onError } : {}),
    };
    switch (type) {
      case "filter": {
        const parsed = filterFromValues(v);
        if (!parsed.ok) Object.assign(next, parsed.errors);
        else step = { type: "filter", filter: parsed.filter };
        break;
      }
      case "convert": {
        const size = Number.parseInt(v.maxDimension ?? "1600", 10);
        if (conversion === "image:resize" && (!Number.isFinite(size) || size < 1 || size > 20000))
          next.maxDimension = "1 to 20000";
        step = {
          ...common,
          type: "convert",
          conversionId: conversion,
          ...(conversion === "image:resize" ? { maxDimension: size } : {}),
          ...(v.parallel ? { parallel: true } : {}),
        };
        break;
      }
      case "rename":
        step = {
          ...common,
          type: "rename",
          rules: {
            ...DEFAULT_RULES,
            find: v.find ?? "",
            replace: v.replace ?? "",
            useRegex: Boolean(v.useRegex),
            template: v.template || "{name}",
            start: Number.parseInt(v.start ?? "1", 10) || 1,
            pad: Math.min(10, Math.max(1, Number.parseInt(v.pad ?? "1", 10) || 1)),
            caseMode: (v.caseMode ?? "keep") as CaseMode,
            prefix: v.prefix ?? "",
            suffix: v.suffix ?? "",
          },
        };
        break;
      case "copy":
      case "move": {
        const dest = (v.destination ?? "").trim();
        if (!dest.startsWith("/") && !dest.startsWith("~"))
          next.destination = "An absolute path, like ~/Pictures/Screenshots";
        step = { ...common, type, destination: dest };
        break;
      }
      case "sync": {
        const dest = (v.destination ?? "").trim();
        if (!dest.startsWith("/") && !dest.startsWith("~")) next.destination = "An absolute path, like /Volumes/Backup";
        step = { ...common, type: "sync", destination: dest, mode: (v.syncMode || "update") as SyncMode };
        break;
      }
      case "createFile": {
        const fileName = (v.fileName ?? "").trim();
        if (!isValidCreateName(fileName)) next.fileName = "A file name, like README.md";
        const content = fileFrom === "clipboard" ? "" : (v.fileContent ?? "");
        if (content.length > MAX_CREATE_CONTENT)
          next.fileContent = `At most ${MAX_CREATE_CONTENT.toLocaleString()} characters; this has ${content.length.toLocaleString()}`;
        step = {
          ...common,
          type: "createFile",
          name: fileName,
          ...(fileFrom === "clipboard" ? { from: "clipboard" as const } : content ? { content } : {}),
        };
        break;
      }
      case "compress":
        step = { ...common, type: "compress", ...(v.archiveName?.trim() ? { name: v.archiveName.trim() } : {}) };
        break;
      case "organize":
        if (!v.ruleId) next.ruleId = "Choose a rule";
        step = { ...common, type: "organize", ruleId: v.ruleId };
        break;
      case "copyPaths":
        step = { ...common, type: "copyPaths", format: (v.format || "path") as PathFormat };
        break;
      default:
        step = { ...common, type } as WorkflowStep;
    }
    setErrors(next);
    if (Object.values(next).some(Boolean) || !step) return;
    if (!validateStep(step)) {
      // A step that doesn't pass here would take the whole workflow with it the next time it's loaded.
      await showToast({
        style: Toast.Style.Failure,
        title: "This step can't be saved",
        message: "One of its values is too long or isn't valid",
      });
      return;
    }
    await onSubmit(step);
    pop();
  }

  return (
    <Form
      navigationTitle={initial ? "Edit Step" : "Add Step"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={initial ? "Save Step" : "Add Step"} icon={Icon.Check} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="type" title="Step" value={type} onChange={(t) => setType(t as StepType)}>
        {STEP_TYPES.map((s) => (
          <Form.Dropdown.Item key={s.value} value={s.value} title={s.title} icon={s.icon} />
        ))}
      </Form.Dropdown>
      {type === "filter" && (
        <>
          <Form.Description text="Only files matching this continue to the next steps." />
          <FilterFields initial={initial?.type === "filter" ? initial.filter : undefined} errors={errors} />
        </>
      )}
      {type === "convert" && (
        <>
          <Form.Dropdown id="conversion" title="Conversion" value={conversion} onChange={setConversion}>
            {WORKFLOW_CONVERSIONS.map((c) => (
              <Form.Dropdown.Item key={c.id} value={c.id} title={c.label} />
            ))}
          </Form.Dropdown>
          {conversion === "image:resize" && (
            <Form.TextField
              placeholder="1600"
              id="maxDimension"
              title="Longest Side (px)"
              defaultValue={String(initial?.type === "convert" ? (initial.maxDimension ?? 1600) : 1600)}
              error={errors.maxDimension}
            />
          )}
          <Form.Checkbox
            id="parallel"
            label="Convert several files at once"
            defaultValue={initial?.type === "convert" ? Boolean(initial.parallel) : false}
          />
        </>
      )}
      {type === "rename" && (
        <>
          <Form.TextField placeholder="Text or pattern to find" id="find" title="Find" defaultValue={r.find} />
          <Form.TextField placeholder="Replace with" id="replace" title="Replace With" defaultValue={r.replace} />
          <Form.Checkbox id="useRegex" label="Regular expression" defaultValue={r.useRegex} />
          <Form.TextField
            placeholder="{name} {n}"
            id="template"
            title="Name Template"
            defaultValue={r.template}
            info="{name} {n} {date} {parent} {ext} and {input.key}"
          />
          <Form.TextField placeholder="1" id="start" title="Counter Start" defaultValue={String(r.start)} />
          <Form.TextField placeholder="2" id="pad" title="Counter Digits" defaultValue={String(r.pad)} />
          <Form.Dropdown id="caseMode" title="Case" defaultValue={r.caseMode}>
            {["keep", "lower", "upper", "title", "sentence", "kebab", "snake", "camel"].map((c) => (
              <Form.Dropdown.Item key={c} value={c} title={c} />
            ))}
          </Form.Dropdown>
          <Form.TextField placeholder="Prefix (optional)" id="prefix" title="Prefix" defaultValue={r.prefix} />
          <Form.TextField placeholder="Suffix (optional)" id="suffix" title="Suffix" defaultValue={r.suffix} />
        </>
      )}
      {(type === "copy" || type === "move") && (
        <Form.TextField
          id="destination"
          title="Folder"
          placeholder="~/Pictures/Screenshots"
          defaultValue={initial && (initial.type === "copy" || initial.type === "move") ? initial.destination : ""}
          error={errors.destination}
          info="Created if missing. Can use {date}, {year}, {month} and {input.key}."
        />
      )}
      {type === "sync" && (
        <>
          <Form.TextField
            id="destination"
            title="Into Folder"
            placeholder="/Volumes/Backup"
            defaultValue={initial?.type === "sync" ? initial.destination : ""}
            error={errors.destination}
            info="Each selected folder is synced into a folder with the same name here; folders that share a name get their parent's name in front. Can use {date} and {input.key}."
          />
          <Form.Dropdown id="syncMode" title="Mode" defaultValue={initial?.type === "sync" ? initial.mode : "update"}>
            {(Object.keys(SYNC_MODE_LABELS) as SyncMode[]).map((m) => (
              <Form.Dropdown.Item key={m} value={m} title={SYNC_MODE_LABELS[m]} />
            ))}
          </Form.Dropdown>
          <Form.Description text="Update copies new and changed files. Add Only never changes existing files. Mirror also removes what isn't in the source. Replaced and removed items go to “.FileKit Versions”, and Undo reverses the sync." />
        </>
      )}
      {type === "createFile" && (
        <>
          <Form.TextField
            id="fileName"
            title="File Name"
            placeholder="README.md"
            value={fileName}
            onChange={setFileName}
            error={errors.fileName}
            info="Created in each selected folder, or in every folder that holds selected files. Can use {date} and {input.key}."
          />
          <Form.Dropdown id="fileFrom" title="Content From" value={fileFrom} onChange={setFileFrom}>
            <Form.Dropdown.Item value="text" title="Text Below" />
            <Form.Dropdown.Item value="clipboard" title="Clipboard" />
          </Form.Dropdown>
          {fileFrom === "clipboard" ? (
            <Form.Description text="Saves what's on the clipboard when the workflow runs: text, a screenshot, a link or a copied file. Without an extension in the name, the right one is added. Only works when you run the workflow yourself." />
          ) : (
            <>
              <Form.Dropdown
                id="fileTemplate"
                title="Fill from Template"
                defaultValue=""
                onChange={applyTemplate}
                info="Replaces the name and content below with a copy of a file template. Make your own with Manage File Templates in FileKit Home."
              >
                <Form.Dropdown.Item value="" title="None" />
                {CATEGORY_ORDER.map((c) => (
                  <Form.Dropdown.Section key={c} title={c}>
                    {templates
                      .filter((t) => t.category === c)
                      .map((t) => (
                        <Form.Dropdown.Item key={t.id} value={t.id} title={t.label} icon={templateIcon(t)} />
                      ))}
                  </Form.Dropdown.Section>
                ))}
              </Form.Dropdown>
              <Form.TextArea
                id="fileContent"
                title="Content"
                enableMarkdown={false}
                placeholder="# {{folder}}"
                value={fileContent}
                onChange={setFileContent}
                error={errors.fileContent}
                info="Optional. Can use {{name}}, {{folder}}, {{date}}, {{year}} and {input.key}."
              />
            </>
          )}
        </>
      )}
      {type === "compress" && (
        <Form.TextField
          id="archiveName"
          title="Archive Name"
          placeholder="Leave empty for the default"
          defaultValue={initial?.type === "compress" ? (initial.name ?? "") : ""}
          info="Can use {date} and {input.key}."
        />
      )}
      {type === "organize" && (
        <Form.Dropdown
          id="ruleId"
          title="Rule"
          defaultValue={initial?.type === "organize" ? initial.ruleId : "preset-by-type"}
          error={errors.ruleId}
        >
          {(rules.data ?? []).map((rule) => (
            <Form.Dropdown.Item key={rule.id} value={rule.id} title={`${rule.name} → ${rule.destination}`} />
          ))}
        </Form.Dropdown>
      )}
      {type === "copyPaths" && (
        <Form.Dropdown
          id="format"
          title="Copy As"
          defaultValue={initial?.type === "copyPaths" ? initial.format : "path"}
        >
          <Form.Dropdown.Item value="path" title="Full Paths" />
          <Form.Dropdown.Item value="name" title="Names" />
          <Form.Dropdown.Item value="relative" title="Relative Paths" />
          <Form.Dropdown.Item value="quoted" title="Shell-Quoted Paths" />
        </Form.Dropdown>
      )}
      {type === "trash" && (
        <Form.Description text="Files go to the macOS Trash. FileKit asks before every run that includes this step." />
      )}
      <Form.Separator />
      <Form.Dropdown id="onError" title="If This Step Fails" defaultValue={initial?.onError ?? "stop"}>
        <Form.Dropdown.Item value="stop" title="Stop the Workflow" />
        <Form.Dropdown.Item value="skip" title="Skip This Step and Continue" />
        <Form.Dropdown.Item value="retry" title="Retry Twice, Then Stop" />
      </Form.Dropdown>
      {type !== "filter" && (
        <Form.Checkbox
          id="conditional"
          label="Only for some files"
          value={conditional}
          onChange={setConditional}
          info="Files that don't match skip this step and continue."
        />
      )}
      {type !== "filter" && conditional && <FilterFields initial={initial?.when} errors={errors} />}
    </Form>
  );
}

function parseInputs(text: string): WorkflowInput[] {
  return text
    .split("\n")
    .map((l) => l.split("|").map((x) => x.trim()))
    .filter((p) => p[0] && /^[A-Za-z0-9_-]{1,30}$/.test(p[0]))
    .slice(0, 10)
    .map(([key, label, def]) => ({ key, label: label || key, defaultValue: def ?? "" }));
}

function WorkflowSettingsForm({ workflow, onSave }: { workflow: Workflow; onSave: (w: Workflow) => Promise<void> }) {
  const { pop } = useNavigation();
  return (
    <Form
      navigationTitle="Workflow Settings"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save"
            onSubmit={async (v: { name: string; removeIntermediates: boolean; inputs: string }) => {
              await onSave({
                ...workflow,
                name: v.name.trim().slice(0, 60) || workflow.name,
                removeIntermediates: v.removeIntermediates,
                inputs: parseInputs(v.inputs),
              });
              pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField placeholder="Prepare Images for Web" id="name" title="Name" defaultValue={workflow.name} />
      <Form.Checkbox
        id="removeIntermediates"
        label="Remove in-between files"
        defaultValue={workflow.removeIntermediates}
        info="Files made by one step and used by a later step are removed at the end, if nothing changed them."
      />
      <Form.TextArea
        id="inputs"
        title="Inputs"
        enableMarkdown={false}
        placeholder={"client | Client Name | Acme"}
        defaultValue={workflow.inputs.map((i) => `${i.key} | ${i.label} | ${i.defaultValue}`).join("\n")}
        info="One per line: key | label | default. Asked for when the workflow runs; use as {input.key} in names and folders."
      />
    </Form>
  );
}

export function WorkflowEditor({ id, onChange }: { id: string; onChange?: () => void }) {
  const { data, isLoading, mutate } = usePromise(
    async (wid: string) => (await store().read()).find((w) => w.id === wid),
    [id],
  );
  const issues = usePromise(async (w?: Workflow) => (w ? checkWorkflow(w, await allRules()) : []), [data], {
    onError: () => undefined,
  });
  if (!data) {
    return <List isLoading={isLoading} />;
  }
  const workflow = data;
  const update = async (next: Workflow) => {
    await mutate(saveWorkflow(next).then(() => next));
    onChange?.();
  };
  const setSteps = (steps: WorkflowStep[]) => update({ ...workflow, steps });
  const move = (i: number, delta: number) => {
    const steps = [...workflow.steps];
    [steps[i], steps[i + delta]] = [steps[i + delta], steps[i]];
    return setSteps(steps);
  };

  const common = (
    <>
      {workflow.steps.length < MAX_STEPS && (
        <Action.Push
          title="Add Step"
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.New}
          target={<StepForm onSubmit={(s) => setSteps([...workflow.steps, s])} />}
        />
      )}
      <Action.Push
        title="Workflow Settings"
        icon={Icon.Gear}
        shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
        target={<WorkflowSettingsForm workflow={workflow} onSave={update} />}
      />
    </>
  );

  return (
    <List
      searchBarPlaceholder="Search steps…"
      isLoading={isLoading}
      navigationTitle={workflow.name}
      actions={<ActionPanel>{common}</ActionPanel>}
    >
      <List.EmptyView
        icon={Icon.List}
        title="No steps yet"
        description="Press ↵ to add the first step."
        actions={<ActionPanel>{common}</ActionPanel>}
      />
      {(issues.data?.length ?? 0) > 0 && (
        <List.Section title="Checks">
          {issues.data?.map((issue, i) => (
            <List.Item
              key={`issue-${i}`}
              title={issue.message}
              icon={
                issue.level === "error"
                  ? { source: Icon.XMarkCircle, tintColor: Color.Red }
                  : { source: Icon.Warning, tintColor: Color.Orange }
              }
              actions={<ActionPanel>{common}</ActionPanel>}
            />
          ))}
        </List.Section>
      )}
      <List.Section
        title="Steps"
        subtitle={workflow.inputs.length ? `Inputs: ${workflow.inputs.map((i) => i.key).join(", ")}` : undefined}
      >
        {workflow.steps.map((step, i) => (
          <List.Item
            key={`${i}-${step.type}`}
            title={`${i + 1}. ${describeStep(step)}`}
            icon={STEP_TYPES.find((t) => t.value === step.type)?.icon ?? Icon.ChevronRight}
            accessories={[
              ...(step.when ? [{ tag: "conditional" }] : []),
              ...(step.onError && step.onError !== "stop"
                ? [{ tag: step.onError === "skip" ? "skip on error" : "retry" }]
                : []),
            ]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Edit Step"
                  icon={Icon.Pencil}
                  target={
                    <StepForm
                      initial={step}
                      onSubmit={(s) => setSteps(workflow.steps.map((x, j) => (j === i ? s : x)))}
                    />
                  }
                />
                {common}
                {i > 0 && (
                  <Action
                    title="Move Earlier"
                    icon={Icon.ArrowUp}
                    shortcut={{ modifiers: ["cmd", "opt"], key: "arrowUp" }}
                    onAction={() => move(i, -1)}
                  />
                )}
                {i < workflow.steps.length - 1 && (
                  <Action
                    title="Move Later"
                    icon={Icon.ArrowDown}
                    shortcut={{ modifiers: ["cmd", "opt"], key: "arrowDown" }}
                    onAction={() => move(i, 1)}
                  />
                )}
                <Action
                  title="Remove Step"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => setSteps(workflow.steps.filter((_, j) => j !== i))}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
