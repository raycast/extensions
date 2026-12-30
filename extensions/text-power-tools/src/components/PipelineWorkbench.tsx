import {
  duplicatePipelineShortcut,
  editPipelineShortcut,
  getShortcutAvailability,
  pasteShortcut,
  shortcutHelpShortcut,
  togglePreviewShortcut,
  viewShortcut,
} from "./shortcuts";
import {
  Action,
  ActionPanel,
  Alert,
  Form,
  Icon,
  Keyboard,
  LaunchType,
  List,
  Toast,
  confirmAlert,
  launchCommand,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ALL_COMMANDS } from "../lib/commands";
import { COMMAND_ICONS } from "../lib/icons";
import { describeInputSource, ResolvedInputSource } from "../lib/inputSource";
import {
  PipelineDefinition,
  PipelineRunResult,
  PipelineStep,
  STARTER_PIPELINES,
  getPipelineStepIds,
  needsSigningKey,
  pipelineHasSensitiveStep,
  pipelineNeedsSigningKey,
  runPipeline,
  savedStep,
} from "../lib/pipelines";
import { formatLineCharStats } from "../lib/preview";
import { getSafeFence } from "../lib/text";
import { CATEGORY_LABELS, CommandDefinition, ExecutionResult } from "../lib/types";
import { ResultView, buildManualConfirmationMarkdown } from "./ResultView";
import { ShortcutHelpView } from "./ShortcutHelpView";
import { deliverResult, readInputAndClipboard } from "./executor";
import { getTransformSettings } from "./settings";
import { deletePipeline, getPrivateIds, getSavedPipelines, savePipeline } from "./storage";

type InputSource = "selection" | "clipboard" | "custom";

const MAX_PREVIEW_INPUT_CHARS = 2000;
const MAX_PREVIEW_OUTPUT_CHARS = 600;
const NUMBER_FIELD_REGEX = /^-?\d+$/;

function newPipelineId(): string {
  return `custom.${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 6)}`;
}

function formatLineCount(lines: number): string {
  return `${lines} ${lines === 1 ? "line" : "lines"}`;
}

function formatParamSummary(params: Record<string, string>): string {
  const entries = Object.entries(params).filter(([, v]) => v !== "");
  if (entries.length === 0) {
    return "";
  }
  return entries.map(([k, v]) => `${k}: ${v}`).join(", ");
}

export interface PipelineTransferContext {
  initialInput: string;
  chainSteps: PipelineStep[];
  initialChainInput: string;
}

export function createPipelineTransferContext(
  output: string,
  effectiveSteps: readonly PipelineStep[],
  effectiveInput: string,
): PipelineTransferContext {
  return {
    initialInput: output,
    chainSteps: effectiveSteps.map(savedStep),
    initialChainInput: effectiveInput,
  };
}

function buildHaltedPipelineMessage(res: PipelineRunResult): string {
  const halted = res.haltedAtStep;
  const haltedPrefix = halted
    ? `Halted at step ${halted.stepIndex + 1}: ${halted.title}`
    : "Halted for manual confirmation";
  const reason = res.confirmationReason ?? res.warning;
  return reason ? `${haltedPrefix} — ${reason}` : haltedPrefix;
}

function buildHaltedPipelineMarkdown(res: PipelineRunResult): string {
  const halted = res.haltedAtStep;
  const header = halted
    ? `> **Pipeline Halted at Step ${halted.stepIndex + 1} (${halted.title}):** Manual confirmation required before running later steps, transferring to Home, or delivering output.`
    : "> **Pipeline Halted:** Manual confirmation required before running later steps, transferring to Home, or delivering output.";
  const details = buildManualConfirmationMarkdown({
    requiresManualConfirmation: true,
    confirmationReason: res.confirmationReason,
    warning: res.warning,
    duplicateKeys: res.duplicateKeys,
  });
  return [header, details].filter(Boolean).join("\n\n");
}

function toSyntheticCommand(pipeline: PipelineDefinition): CommandDefinition {
  return {
    id: pipeline.id,
    title: pipeline.name,
    category: "Format",
    kind: "transform",
    execute: () => ({ output: "" }),
  };
}

function getDefaultParams(cmd: CommandDefinition): Record<string, string> {
  const result: Record<string, string> = {};
  for (const p of cmd.parameters ?? []) {
    if (p.persist === false) continue;
    if (p.defaultValue !== undefined) {
      result[p.name] = p.defaultValue;
    } else if (p.type === "select") {
      result[p.name] = p.options?.[0]?.value ?? "";
    } else {
      result[p.name] = "";
    }
  }
  return result;
}

interface StepParamFormProps {
  command: CommandDefinition;
  initialParams?: Record<string, string>;
  submitTitle: string;
  onSubmitParams: (params: Record<string, string>) => void;
}

function StepParamForm({ command, initialParams, submitTitle, onSubmitParams }: StepParamFormProps) {
  const defs = (command.parameters ?? []).filter((p) => p.persist !== false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({});

  async function handleSubmit(values: Record<string, string>) {
    const nextErrors: Record<string, string | undefined> = {};
    let firstError: { title: string; message: string } | null = null;

    for (const p of defs) {
      const raw = values[p.name];
      if (p.required && !raw?.length) {
        const message = `${p.label} is required`;
        nextErrors[p.name] = message;
        firstError ??= { title: "Missing Required Field", message };
        continue;
      }
      if (p.type === "number" && raw !== undefined && raw.trim() !== "" && !NUMBER_FIELD_REGEX.test(raw.trim())) {
        const message = `${p.label} must be a valid integer`;
        nextErrors[p.name] = message;
        firstError ??= { title: "Invalid Number", message };
        continue;
      }
      if (p.type === "float" && raw !== undefined && raw.trim() !== "" && !Number.isFinite(Number(raw.trim()))) {
        const message = `${p.label} must be a valid number`;
        nextErrors[p.name] = message;
        firstError ??= { title: "Invalid Number", message };
      }
    }

    if (firstError) {
      setFieldErrors(nextErrors);
      await showFailureToast(firstError.message, { title: firstError.title });
      return;
    }

    setFieldErrors({});
    onSubmitParams(values);
  }

  return (
    <Form
      navigationTitle={command.title}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={submitTitle} icon={Icon.Checkmark} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Step Command" text={command.title} />
      {defs.map((p) => {
        const rawInitial = initialParams?.[p.name];
        const hasInitial = rawInitial !== undefined && rawInitial !== "";
        if (p.type === "select" && p.options) {
          return (
            <Form.Dropdown
              key={p.name}
              id={p.name}
              title={p.label}
              defaultValue={hasInitial ? rawInitial : (p.defaultValue ?? p.options[0]?.value)}
            >
              {p.options.map((opt) => (
                <Form.Dropdown.Item key={opt.value} value={opt.value} title={opt.title} />
              ))}
            </Form.Dropdown>
          );
        }
        const textProps = {
          key: p.name,
          id: p.name,
          title: p.label,
          placeholder: p.placeholder ?? p.defaultValue,
          defaultValue: hasInitial ? rawInitial : (p.defaultValue ?? ""),
          error: fieldErrors[p.name],
          onChange: () => {
            if (fieldErrors[p.name]) {
              setFieldErrors((prev) => ({ ...prev, [p.name]: undefined }));
            }
          },
        };
        if (p.type === "text" && p.multiline) {
          return <Form.TextArea {...textProps} />;
        }
        return <Form.TextField {...textProps} />;
      })}
    </Form>
  );
}

interface PipelineEditorProps {
  mode: "create" | "edit" | "duplicate";
  initialPipeline: PipelineDefinition;
  commandsById: ReadonlyMap<string, CommandDefinition>;
  privateIds: readonly string[];
  inputText: string;
  clipboardText: string;
  inputSourceLabel: string;
  onSaved: () => Promise<void> | void;
}

function PipelineEditor({
  mode,
  initialPipeline,
  commandsById,
  privateIds,
  inputText: workbenchInput,
  clipboardText: workbenchClipboard,
  inputSourceLabel,
  onSaved,
}: PipelineEditorProps) {
  const { push, pop } = useNavigation();
  const [steps, setSteps] = useState<PipelineStep[]>(() =>
    initialPipeline.steps.map((s) => ({
      commandId: s.commandId,
      params: { ...s.params },
      ...(s.enabled === false ? { enabled: false } : {}),
    })),
  );

  const pipelineCommands = useMemo(
    () => ALL_COMMANDS.filter((cmd) => cmd.kind === "transform" || cmd.kind === "generate"),
    [],
  );

  function openAddStepPicker() {
    push(
      <List navigationTitle="Add Pipeline Step" searchBarPlaceholder="Search transform or generate commands...">
        {pipelineCommands.map((cmd) => {
          const hasParams = (cmd.parameters?.length ?? 0) > 0;
          return (
            <List.Item
              key={cmd.id}
              title={cmd.title}
              subtitle={CATEGORY_LABELS[cmd.category]}
              icon={COMMAND_ICONS[cmd.id] ? { source: COMMAND_ICONS[cmd.id] } : Icon.Gear}
              accessories={hasParams ? [{ icon: Icon.Gear, tooltip: "Configure parameters" }] : undefined}
              keywords={[...(cmd.keywords ?? []), cmd.title, cmd.id, CATEGORY_LABELS[cmd.category]]}
              actions={
                <ActionPanel>
                  <Action
                    title={hasParams ? "Configure & Add Step" : "Add Step"}
                    icon={Icon.Plus}
                    onAction={() => {
                      if (!hasParams) {
                        setSteps((prev) => [...prev, { commandId: cmd.id, params: getDefaultParams(cmd) }]);
                        pop();
                        return;
                      }
                      push(
                        <StepParamForm
                          command={cmd}
                          submitTitle="Add Step"
                          onSubmitParams={(params) => {
                            setSteps((prev) => [...prev, { commandId: cmd.id, params: { ...params } }]);
                            pop();
                            pop();
                          }}
                        />,
                      );
                    }}
                  />
                </ActionPanel>
              }
            />
          );
        })}
      </List>,
    );
  }

  function openEditStepParams(index: number) {
    const step = steps[index];
    const cmd = commandsById.get(step.commandId);
    if (!cmd || !cmd.parameters?.length) {
      return;
    }
    push(
      <StepParamForm
        command={cmd}
        initialParams={step.params}
        submitTitle="Update Step"
        onSubmitParams={(params) => {
          setSteps((prev) =>
            prev.map((s, i) => (i === index ? { ...s, commandId: s.commandId, params: { ...params } } : s)),
          );
          pop();
        }}
      />,
    );
  }

  function toggleStepEnabled(index: number) {
    setSteps((prev) =>
      prev.map((s, i) => {
        if (i !== index) {
          return s;
        }
        const nextEnabled = s.enabled === false;
        if (nextEnabled) {
          const rest = { commandId: s.commandId, params: { ...s.params } };
          return rest;
        }
        return { ...s, enabled: false };
      }),
    );
  }

  async function runUpToStep(index: number, keys?: Record<string, string>) {
    const requiresKey = pipelineNeedsSigningKey(steps, index);
    if (!keys && requiresKey) {
      push(
        <Form
          navigationTitle={`Run Steps 1–${index + 1}`}
          actions={
            <ActionPanel>
              <Action.SubmitForm
                title="Continue"
                onSubmit={async (values: Record<string, string>) => {
                  const missing = steps
                    .slice(0, index + 1)
                    .some((s, i) => s.enabled !== false && needsSigningKey(s) && !values[String(i)]);
                  if (missing) {
                    await showFailureToast("Signing key required", { title: "Enter all signing keys" });
                    return;
                  }
                  pop();
                  await runUpToStep(index, values);
                }}
              />
            </ActionPanel>
          }
        >
          {steps
            .slice(0, index + 1)
            .map((step, i) =>
              step.enabled !== false && needsSigningKey(step) ? (
                <Form.PasswordField key={i} id={String(i)} title={`Step ${i + 1} Signing Key`} />
              ) : null,
            )}
        </Form>,
      );
      return;
    }

    try {
      const input = workbenchInput;
      const clipboard = workbenchClipboard;
      const runnableSteps = steps.map((step, i) =>
        i <= index && step.enabled !== false && needsSigningKey(step)
          ? { ...step, params: { ...step.params, secret: keys?.[String(i)] ?? "" } }
          : step,
      );
      const res = runPipeline(runnableSteps, commandsById, input, clipboard, getTransformSettings(), false, index);
      const partialSteps = steps.slice(0, index + 1);
      const partialPipeline: PipelineDefinition = {
        ...initialPipeline,
        name: `${initialPipeline.name || "Pipeline"} (Steps 1–${index + 1})`,
        steps: partialSteps,
      };
      const isPrivate = pipelineHasSensitiveStep(steps, privateIds);
      const isHalted = Boolean(res.requiresManualConfirmation || res.haltedAtStep);
      const execResult: ExecutionResult = {
        output: res.output,
        warning: res.warning,
        requiresManualConfirmation: res.requiresManualConfirmation,
        confirmationReason: res.confirmationReason,
        duplicateKeys: res.duplicateKeys,
        message: isHalted
          ? buildHaltedPipelineMessage(res)
          : `${res.steps.length} active ${res.steps.length === 1 ? "step" : "steps"} (up to step ${index + 1})`,
        ...(isPrivate
          ? {}
          : {
              history: {
                input,
                stepIds: getPipelineStepIds(steps, index),
                isPipeline: true,
              },
            }),
      };
      push(
        <ResultView
          command={toSyntheticCommand(partialPipeline)}
          result={execResult}
          input={input}
          inputSourceLabel={inputSourceLabel}
          statusLabel={
            res.haltedAtStep
              ? `Halted at Step ${res.haltedAtStep.stepIndex + 1}`
              : isHalted
                ? "Manual Review Required"
                : "Full Result"
          }
          chainSteps={isHalted ? undefined : partialSteps}
        />,
      );
    } catch (err) {
      await showFailureToast(err, { title: "Partial pipeline failed" });
    }
  }

  function moveStep(index: number, delta: -1 | 1) {
    setSteps((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  }

  function removeStep(index: number) {
    setSteps((prev) => prev.filter((_, i) => i !== index));
  }

  async function openSaveForm() {
    if (steps.length === 0) {
      await showFailureToast("Add at least one step before saving.", { title: "Pipeline is empty" });
      return;
    }
    const defaultName = mode === "duplicate" ? `${initialPipeline.name} (Copy)` : initialPipeline.name;
    push(
      <Form
        navigationTitle={mode === "edit" ? "Save Pipeline Changes" : "Save Pipeline"}
        actions={
          <ActionPanel>
            <Action.SubmitForm
              title="Save Pipeline"
              icon={Icon.SaveDocument}
              onSubmit={async (values: { name: string; description: string }) => {
                const name = (values.name ?? "").trim();
                if (!name) {
                  await showFailureToast("Pipeline name is required.", { title: "Missing Name" });
                  return;
                }
                try {
                  const id = mode === "edit" ? initialPipeline.id : newPipelineId();
                  await savePipeline({
                    id,
                    name,
                    description: (values.description ?? "").trim() || undefined,
                    builtIn: false,
                    steps: steps.map((s) => ({
                      commandId: s.commandId,
                      params: { ...s.params },
                      ...(s.enabled === false ? { enabled: false } : {}),
                    })),
                  });
                  await onSaved();
                  await showToast({
                    style: Toast.Style.Success,
                    title: mode === "edit" ? "Pipeline updated" : "Pipeline saved",
                    message: name,
                  });
                  pop();
                  pop();
                } catch (err) {
                  await showFailureToast(err, { title: "Failed to save pipeline" });
                }
              }}
            />
          </ActionPanel>
        }
      >
        <Form.TextField id="name" title="Pipeline Name" placeholder="e.g. Clean & Sort" defaultValue={defaultName} />
        <Form.TextArea
          id="description"
          title="Description"
          placeholder="Optional description of what this pipeline does..."
          defaultValue={initialPipeline.description ?? ""}
        />
        <Form.Description
          title="Steps"
          text={steps.map((s, idx) => `${idx + 1}. ${commandsById.get(s.commandId)?.title ?? s.commandId}`).join("\n")}
        />
      </Form>,
    );
  }

  const editorTitle =
    mode === "edit" ? `Edit: ${initialPipeline.name}` : mode === "duplicate" ? "Duplicate Pipeline" : "New Pipeline";

  return (
    <List
      navigationTitle={editorTitle}
      searchBarPlaceholder="Filter steps..."
      actions={
        <ActionPanel>
          <Action title="Add Step" icon={Icon.Plus} onAction={openAddStepPicker} />
          <Action
            title="Save Pipeline"
            icon={Icon.SaveDocument}
            shortcut={Keyboard.Shortcut.Common.Save}
            onAction={() => void openSaveForm()}
          />
        </ActionPanel>
      }
    >
      {steps.length === 0 ? (
        <List.EmptyView
          title="No Steps Yet"
          description="Press Enter to add your first transform or generate step."
          icon={Icon.List}
          actions={
            <ActionPanel>
              <Action title="Add Step" icon={Icon.Plus} onAction={openAddStepPicker} />
            </ActionPanel>
          }
        />
      ) : (
        steps.map((step, index) => {
          const cmd = commandsById.get(step.commandId);
          const hasParams = Boolean(cmd?.parameters?.length);
          const isDisabled = step.enabled === false;
          const titleBase = cmd ? cmd.title : `Unknown: ${step.commandId}`;
          const title = isDisabled ? `[Disabled] ${titleBase}` : titleBase;
          const paramSummary =
            formatParamSummary(step.params) +
            (!isDisabled && needsSigningKey(step) ? " · Key requested at run time" : "");
          return (
            <List.Item
              key={`${step.commandId}-${index}`}
              title={title}
              subtitle={paramSummary || (cmd ? undefined : step.commandId)}
              icon={
                isDisabled
                  ? Icon.CircleDisabled
                  : cmd && COMMAND_ICONS[cmd.id]
                    ? { source: COMMAND_ICONS[cmd.id] }
                    : cmd
                      ? Icon.Checkmark
                      : Icon.ExclamationMark
              }
              accessories={[{ text: isDisabled ? `Step ${index + 1} (Off)` : `Step ${index + 1}` }]}
              actions={
                <ActionPanel>
                  <Action title="Run up to This Step" icon={Icon.Play} onAction={() => void runUpToStep(index)} />
                  <Action
                    title={isDisabled ? "Enable Step" : "Disable Step"}
                    icon={isDisabled ? Icon.CheckCircle : Icon.CircleDisabled}
                    onAction={() => toggleStepEnabled(index)}
                  />
                  <Action
                    title="Add Step"
                    icon={Icon.Plus}
                    shortcut={Keyboard.Shortcut.Common.New}
                    onAction={openAddStepPicker}
                  />
                  <Action
                    title="Save Pipeline"
                    icon={Icon.SaveDocument}
                    shortcut={Keyboard.Shortcut.Common.Save}
                    onAction={() => void openSaveForm()}
                  />
                  {hasParams ? (
                    <Action
                      title="Edit Step Parameters"
                      icon={Icon.Gear}
                      shortcut={Keyboard.Shortcut.Common.Edit}
                      onAction={() => openEditStepParams(index)}
                    />
                  ) : null}
                  {index > 0 ? (
                    <Action
                      title="Move Step up"
                      icon={Icon.ArrowUp}
                      shortcut={Keyboard.Shortcut.Common.MoveUp}
                      onAction={() => moveStep(index, -1)}
                    />
                  ) : null}
                  {index < steps.length - 1 ? (
                    <Action
                      title="Move Step Down"
                      icon={Icon.ArrowDown}
                      shortcut={Keyboard.Shortcut.Common.MoveDown}
                      onAction={() => moveStep(index, 1)}
                    />
                  ) : null}
                  <Action
                    title="Remove Step"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={() => removeStep(index)}
                  />
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}

interface PipelinePreview {
  markdown: string;
  subtitle: string;
  result?: PipelineRunResult;
  cacheKey?: string;
}

export function PipelineWorkbench() {
  const { push, pop } = useNavigation();
  const [source, setSource] = useState<InputSource>("selection");
  const [inputText, setInputText] = useState<string>("");
  const [clipboardText, setClipboardText] = useState<string>("");
  const [customText, setCustomText] = useState<string>("");
  const [resolvedSource, setResolvedSource] = useState<ResolvedInputSource>("empty");
  const [stepOverrides, setStepOverrides] = useState<Record<string, Record<number, boolean>>>({});
  const [savedPipelines, setSavedPipelines] = useState<PipelineDefinition[]>([]);
  const [privateIds, setPrivateIds] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [showPreview, setShowPreview] = useState<boolean>(true);

  const customTextRef = useRef(customText);
  customTextRef.current = customText;
  const refreshSeqRef = useRef(0);

  const commandsById = useMemo(() => new Map(ALL_COMMANDS.map((cmd) => [cmd.id, cmd])), []);

  const loadSavedPipelines = useCallback(async () => {
    try {
      const [loaded, priv] = await Promise.all([getSavedPipelines(), getPrivateIds().catch(() => [] as string[])]);
      setSavedPipelines(loaded);
      setPrivateIds(priv);
    } catch {
      // Non-fatal
    }
  }, []);

  const refreshInput = useCallback(async (nextSource: InputSource) => {
    const seq = ++refreshSeqRef.current;
    setIsLoading(true);
    try {
      const {
        input,
        clipboard,
        resolvedSource: nextResolved,
      } = await readInputAndClipboard({
        readSelection: nextSource === "selection",
      });
      if (seq !== refreshSeqRef.current) {
        return;
      }
      setClipboardText(clipboard);
      setResolvedSource(nextResolved);
      if (nextSource === "custom") {
        setInputText(customTextRef.current);
      } else if (nextSource === "clipboard") {
        setInputText(clipboard);
      } else {
        setInputText(input);
      }
    } finally {
      if (seq === refreshSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadSavedPipelines();
  }, [loadSavedPipelines]);

  useEffect(() => {
    void refreshInput(source);
    return () => {
      refreshSeqRef.current += 1;
    };
  }, [source, refreshInput]);

  const effectiveInput = source === "custom" ? customText : inputText;
  const inputSourceLabel = describeInputSource(source, resolvedSource);

  const allPipelines = useMemo(() => [...savedPipelines, ...STARTER_PIPELINES], [savedPipelines]);

  function getEffectiveSteps(pipeline: PipelineDefinition): PipelineStep[] {
    const overrides = stepOverrides[pipeline.id];
    return pipeline.steps.map((step, index) => {
      const enabled = overrides?.[index] ?? step.enabled !== false;
      return {
        commandId: step.commandId,
        params: { ...step.params },
        ...(enabled ? {} : { enabled: false }),
      };
    });
  }

  function toggleStepEnabled(pipeline: PipelineDefinition, index: number) {
    const current = getEffectiveSteps(pipeline)[index];
    if (!current) return;
    const nextEnabled = current.enabled === false;
    setStepOverrides((prev) => ({
      ...prev,
      [pipeline.id]: { ...(prev[pipeline.id] ?? {}), [index]: nextEnabled },
    }));
  }

  const [selectedId, setSelectedId] = useState<string>();
  const [revision, setRevision] = useState(0);
  const selected = allPipelines.find((p) => p.id === selectedId) ?? allPipelines[0];
  const activePreview = useMemo((): PipelinePreview | undefined => {
    void revision;
    void stepOverrides;
    if (isLoading || !selected) return;
    const pipeline = selected;
    const effectiveSteps = getEffectiveSteps(pipeline);
    if (pipelineNeedsSigningKey(effectiveSteps)) {
      return { markdown: "Signing key required. Run the pipeline to enter it.", subtitle: "Requires key" };
    }
    if (effectiveInput.length > MAX_PREVIEW_INPUT_CHARS) {
      return { markdown: "Large input. Use View Full Result to process the original text.", subtitle: "Large input" };
    }
    const settings = getTransformSettings();
    const cacheKey = JSON.stringify([pipeline.id, effectiveInput, clipboardText, settings, effectiveSteps]);
    const header = [
      `### ${pipeline.name}`,
      pipeline.description ? `_${pipeline.description}_` : "",
      `**Input Source:** ${inputSourceLabel} (${formatLineCharStats(effectiveInput)})`,
    ].filter(Boolean);
    try {
      const res: PipelineRunResult = runPipeline(
        effectiveSteps,
        commandsById,
        effectiveInput,
        clipboardText,
        settings,
        false,
      );
      const isHalted = Boolean(res.requiresManualConfirmation || res.haltedAtStep);
      const trace = res.steps
        .map((step) => `${step.stepIndex + 1}. ${step.title} (${formatLineCount(step.lines)})`)
        .join(" → ");
      const outPreview =
        res.output.length > MAX_PREVIEW_OUTPUT_CHARS ? `${res.output.slice(0, MAX_PREVIEW_OUTPUT_CHARS)}…` : res.output;
      const fence = getSafeFence(outPreview);
      const lines = [
        ...header,
        isHalted ? buildHaltedPipelineMarkdown(res) : res.warning ? `> **Warning:** ${res.warning}` : "",
        `${fence}text\n${outPreview || "(empty)"}\n${fence}`,
        trace ? `**Trace:** ${trace}` : "",
      ].filter(Boolean);
      const firstLine = res.output.split(/\r?\n/, 1)[0] ?? "";
      const clipped = firstLine.length > 50 ? `${firstLine.slice(0, 50)}…` : firstLine;
      const subtitle = isHalted
        ? res.haltedAtStep
          ? `Halted at step ${res.haltedAtStep.stepIndex + 1}: ${res.haltedAtStep.title}`
          : "Manual confirmation required"
        : clipped || "Empty output";
      return { markdown: lines.join("\n\n"), subtitle, result: res, cacheKey };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { markdown: [...header, "**Preview error:** " + message].join("\n\n"), subtitle: message, cacheKey };
    }
  }, [selected, commandsById, effectiveInput, clipboardText, isLoading, revision, stepOverrides, inputSourceLabel]);

  async function runSelectedPipeline(
    pipeline: PipelineDefinition,
    mode: "paste" | "copy" | "detail",
    keys?: Record<string, string>,
  ) {
    if (isLoading) return;
    const effectiveSteps = getEffectiveSteps(pipeline);
    if (!keys && pipelineNeedsSigningKey(effectiveSteps)) {
      push(
        <Form
          navigationTitle="Run Pipeline"
          actions={
            <ActionPanel>
              <Action.SubmitForm
                title="Continue"
                onSubmit={async (values: Record<string, string>) => {
                  if (
                    effectiveSteps.some(
                      (step, i) => step.enabled !== false && needsSigningKey(step) && !values[String(i)],
                    )
                  ) {
                    await showFailureToast("Signing key required", { title: "Enter all signing keys" });
                    return;
                  }
                  pop();
                  await runSelectedPipeline(pipeline, mode, values);
                }}
              />
            </ActionPanel>
          }
        >
          {effectiveSteps.map((step, i) =>
            step.enabled !== false && needsSigningKey(step) ? (
              <Form.PasswordField key={i} id={String(i)} title={`Step ${i + 1} Signing Key`} />
            ) : null,
          )}
        </Form>,
      );
      return;
    }
    try {
      const steps = effectiveSteps.map((step, i) =>
        step.enabled !== false && needsSigningKey(step)
          ? { ...step, params: { ...step.params, secret: keys?.[String(i)] ?? "" } }
          : step,
      );
      const settings = getTransformSettings();
      const cacheKey = JSON.stringify([pipeline.id, effectiveInput, clipboardText, settings, effectiveSteps]);
      const cached =
        pipeline === selected && !keys && activePreview?.cacheKey === cacheKey ? activePreview.result : undefined;
      const res = cached ?? runPipeline(steps, commandsById, effectiveInput, clipboardText, settings, false);
      const synthetic = toSyntheticCommand(pipeline);
      const isPrivate = pipelineHasSensitiveStep(pipeline.steps, privateIds);
      const isHalted = Boolean(res.requiresManualConfirmation || res.haltedAtStep);
      const execResult: ExecutionResult = {
        output: res.output,
        warning: res.warning,
        requiresManualConfirmation: res.requiresManualConfirmation,
        confirmationReason: res.confirmationReason,
        duplicateKeys: res.duplicateKeys,
        message: isHalted
          ? buildHaltedPipelineMessage(res)
          : `${res.steps.length} ${res.steps.length === 1 ? "step" : "steps"}`,
      };
      if (!isPrivate) {
        execResult.history = {
          input: effectiveInput,
          stepIds: getPipelineStepIds(effectiveSteps),
          isPipeline: true,
        };
      }
      if (isHalted) {
        push(
          <ResultView
            command={synthetic}
            result={execResult}
            input={effectiveInput}
            inputSourceLabel={inputSourceLabel}
            statusLabel={
              res.haltedAtStep ? `Halted at Step ${res.haltedAtStep.stepIndex + 1}` : "Manual Review Required"
            }
          />,
        );
        return;
      }
      if (mode === "paste" || mode === "copy") {
        await deliverResult(synthetic, execResult, mode, { useHUD: true });
      } else {
        push(
          <ResultView
            command={synthetic}
            result={execResult}
            input={effectiveInput}
            inputSourceLabel={inputSourceLabel}
            chainSteps={effectiveSteps}
            onUseAsInput={async (text) => {
              try {
                await launchCommand({
                  name: "index",
                  type: LaunchType.UserInitiated,
                  context: createPipelineTransferContext(text, effectiveSteps, effectiveInput),
                });
                return true;
              } catch (err) {
                await showFailureToast(err, { title: "Failed to open Text Power Tools" });
                return false;
              }
            }}
          />,
        );
      }
    } catch (err) {
      await showFailureToast(err, { title: "Pipeline failed" });
    }
  }

  async function runPipelineUpTo(pipeline: PipelineDefinition, index: number, keys?: Record<string, string>) {
    if (isLoading) return;
    const effectiveSteps = getEffectiveSteps(pipeline);
    if (!keys && pipelineNeedsSigningKey(effectiveSteps, index)) {
      push(
        <Form
          navigationTitle={`Run Steps 1–${index + 1}`}
          actions={
            <ActionPanel>
              <Action.SubmitForm
                title="Continue"
                onSubmit={async (values: Record<string, string>) => {
                  const missing = effectiveSteps
                    .slice(0, index + 1)
                    .some((step, i) => step.enabled !== false && needsSigningKey(step) && !values[String(i)]);
                  if (missing) {
                    await showFailureToast("Signing key required", { title: "Enter all signing keys" });
                    return;
                  }
                  pop();
                  await runPipelineUpTo(pipeline, index, values);
                }}
              />
            </ActionPanel>
          }
        >
          {effectiveSteps
            .slice(0, index + 1)
            .map((step, i) =>
              step.enabled !== false && needsSigningKey(step) ? (
                <Form.PasswordField key={i} id={String(i)} title={`Step ${i + 1} Signing Key`} />
              ) : null,
            )}
        </Form>,
      );
      return;
    }
    try {
      const prefix = effectiveSteps.slice(0, index + 1);
      const runnable = prefix.map((step, i) =>
        step.enabled !== false && needsSigningKey(step)
          ? { ...step, params: { ...step.params, secret: keys?.[String(i)] ?? "" } }
          : step,
      );
      const res = runPipeline(
        runnable,
        commandsById,
        effectiveInput,
        clipboardText,
        getTransformSettings(),
        false,
        index,
      );
      const partialPipeline: PipelineDefinition = {
        ...pipeline,
        name: `${pipeline.name || "Pipeline"} (Steps 1–${index + 1})`,
        steps: prefix,
      };
      const isPrivate = pipelineHasSensitiveStep(pipeline.steps, privateIds);
      const isHalted = Boolean(res.requiresManualConfirmation || res.haltedAtStep);
      const execResult: ExecutionResult = {
        output: res.output,
        warning: res.warning,
        requiresManualConfirmation: res.requiresManualConfirmation,
        confirmationReason: res.confirmationReason,
        duplicateKeys: res.duplicateKeys,
        message: isHalted
          ? buildHaltedPipelineMessage(res)
          : `${res.steps.length} active ${res.steps.length === 1 ? "step" : "steps"} (up to step ${index + 1})`,
        ...(isPrivate
          ? {}
          : {
              history: {
                input: effectiveInput,
                stepIds: getPipelineStepIds(effectiveSteps, index),
                isPipeline: true,
              },
            }),
      };
      push(
        <ResultView
          command={toSyntheticCommand(partialPipeline)}
          result={execResult}
          input={effectiveInput}
          inputSourceLabel={inputSourceLabel}
          statusLabel={
            res.haltedAtStep
              ? `Halted at Step ${res.haltedAtStep.stepIndex + 1}`
              : isHalted
                ? "Manual Review Required"
                : "Full Result"
          }
          chainSteps={isHalted ? undefined : prefix}
        />,
      );
    } catch (err) {
      await showFailureToast(err, { title: "Partial pipeline failed" });
    }
  }

  function openCreateEditor() {
    push(
      <PipelineEditor
        mode="create"
        initialPipeline={{ id: newPipelineId(), name: "", description: "", builtIn: false, steps: [] }}
        commandsById={commandsById}
        privateIds={privateIds}
        inputText={effectiveInput}
        clipboardText={clipboardText}
        inputSourceLabel={inputSourceLabel}
        onSaved={loadSavedPipelines}
      />,
    );
  }

  function openEditEditor(pipeline: PipelineDefinition) {
    push(
      <PipelineEditor
        mode="edit"
        initialPipeline={pipeline}
        commandsById={commandsById}
        privateIds={privateIds}
        inputText={effectiveInput}
        clipboardText={clipboardText}
        inputSourceLabel={inputSourceLabel}
        onSaved={loadSavedPipelines}
      />,
    );
  }

  function openDuplicateEditor(pipeline: PipelineDefinition) {
    push(
      <PipelineEditor
        mode="duplicate"
        initialPipeline={{ ...pipeline, steps: getEffectiveSteps(pipeline) }}
        commandsById={commandsById}
        privateIds={privateIds}
        inputText={effectiveInput}
        clipboardText={clipboardText}
        inputSourceLabel={inputSourceLabel}
        onSaved={loadSavedPipelines}
      />,
    );
  }

  async function handleDeletePipeline(pipeline: PipelineDefinition) {
    const confirmed = await confirmAlert({
      title: `Delete "${pipeline.name}"?`,
      message: "This custom pipeline will be permanently removed.",
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) {
      return;
    }
    try {
      setSavedPipelines(await deletePipeline(pipeline.id));
      await showToast({ style: Toast.Style.Success, title: "Pipeline deleted", message: pipeline.name });
    } catch (err) {
      await showFailureToast(err, { title: "Failed to delete pipeline" });
    }
  }

  function openCustomInputEditor() {
    push(
      <Form
        navigationTitle="Custom Input Text"
        actions={
          <ActionPanel>
            <Action.SubmitForm
              title="Use This Input"
              onSubmit={(values: { text: string }) => {
                const next = values.text ?? "";
                setCustomText(next);
                setInputText(next);
                setSource("custom");
                pop();
              }}
            />
          </ActionPanel>
        }
      >
        <Form.TextArea
          id="text"
          title="Input Text"
          placeholder="Enter or paste text to run through pipelines..."
          defaultValue={effectiveInput}
        />
      </Form>,
    );
  }

  function renderPipelineItem(pipeline: PipelineDefinition, isCustom: boolean) {
    const preview = pipeline === selected ? activePreview : undefined;
    const effectiveSteps = getEffectiveSteps(pipeline);
    const requiresSigningKey = pipelineNeedsSigningKey(effectiveSteps);
    const availability = getShortcutAvailability({ requiresSigningKey });
    const isPreviewHalted = Boolean(preview?.result?.requiresManualConfirmation || preview?.result?.haltedAtStep);
    const enabledCount = effectiveSteps.filter((step) => step.enabled !== false).length;
    return (
      <List.Item
        key={pipeline.id}
        id={pipeline.id}
        title={pipeline.name}
        subtitle={showPreview ? undefined : preview?.subtitle}
        icon={isCustom ? Icon.Wand : Icon.Layers}
        accessories={
          showPreview
            ? undefined
            : [
                {
                  text: `${enabledCount}/${effectiveSteps.length} ${effectiveSteps.length === 1 ? "step" : "steps"}`,
                },
              ]
        }
        keywords={[pipeline.name, pipeline.description ?? "", ...pipeline.steps.map((s) => s.commandId)]}
        detail={showPreview ? <List.Item.Detail markdown={preview?.markdown ?? ""} /> : undefined}
        actions={
          <ActionPanel>
            {isPreviewHalted ? (
              <Action
                title="Review Halted Result"
                shortcut={viewShortcut}
                icon={Icon.ExclamationMark}
                onAction={() => void runSelectedPipeline(pipeline, "detail")}
              />
            ) : (
              <>
                {availability.canPaste ? (
                  <Action
                    title="Paste Result"
                    shortcut={pasteShortcut}
                    icon={Icon.Document}
                    onAction={() => void runSelectedPipeline(pipeline, "paste")}
                  />
                ) : null}
                <Action
                  title="Copy Result to Clipboard"
                  icon={Icon.Clipboard}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                  onAction={() => void runSelectedPipeline(pipeline, "copy")}
                />
                <Action
                  title="View Full Result"
                  icon={Icon.Eye}
                  shortcut={viewShortcut}
                  onAction={() => void runSelectedPipeline(pipeline, "detail")}
                />
              </>
            )}
            <ActionPanel.Submenu title="Run Partial Pipeline" icon={Icon.Play}>
              {effectiveSteps.map((step, index) => {
                const cmd = commandsById.get(step.commandId);
                return (
                  <Action
                    key={`${pipeline.id}-up-to-${index}`}
                    title={`1–${index + 1}. ${cmd?.title ?? step.commandId}${step.enabled === false ? " (Disabled)" : ""}`}
                    onAction={() => void runPipelineUpTo(pipeline, index)}
                  />
                );
              })}
            </ActionPanel.Submenu>
            <ActionPanel.Submenu title="Toggle Step Enabled" icon={Icon.CheckCircle}>
              {effectiveSteps.map((step, index) => {
                const cmd = commandsById.get(step.commandId);
                const disabled = step.enabled === false;
                return (
                  <Action
                    key={`${pipeline.id}-toggle-${index}`}
                    title={`${disabled ? "Enable" : "Disable"} Step ${index + 1}: ${cmd?.title ?? step.commandId}`}
                    onAction={() => toggleStepEnabled(pipeline, index)}
                  />
                );
              })}
            </ActionPanel.Submenu>
            <Action title="Regenerate Preview" icon={Icon.ArrowClockwise} onAction={() => setRevision((n) => n + 1)} />
            <ActionPanel.Section title="Manage Pipelines">
              <Action
                title="Create Pipeline"
                icon={Icon.Plus}
                shortcut={Keyboard.Shortcut.Common.New}
                onAction={openCreateEditor}
              />
              {isCustom ? (
                <Action
                  title="Edit Pipeline"
                  icon={Icon.Gear}
                  shortcut={editPipelineShortcut}
                  onAction={() => openEditEditor(pipeline)}
                />
              ) : null}
              <Action
                title="Duplicate as Custom Pipeline"
                icon={Icon.Duplicate}
                shortcut={duplicatePipelineShortcut}
                onAction={() => openDuplicateEditor(pipeline)}
              />
              {isCustom ? (
                <Action
                  title="Delete Pipeline"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => void handleDeletePipeline(pipeline)}
                />
              ) : null}
            </ActionPanel.Section>
            <ActionPanel.Section title="Input & Preview">
              <Action
                title={showPreview ? "Hide Preview" : "Show Preview"}
                icon={Icon.Sidebar}
                shortcut={togglePreviewShortcut}
                onAction={() => setShowPreview((prev) => !prev)}
              />
              <Action
                title="Edit Custom Input"
                icon={Icon.Pencil}
                shortcut={Keyboard.Shortcut.Common.Edit}
                onAction={openCustomInputEditor}
              />
              <Action
                title="Refresh Input"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => {
                  if (source === "custom") {
                    setSource("selection");
                  } else {
                    void refreshInput(source);
                  }
                }}
              />
              <Action
                title="Shortcut Help"
                icon={Icon.QuestionMarkCircle}
                shortcut={shortcutHelpShortcut}
                onAction={() =>
                  push(
                    <ShortcutHelpView
                      screenTitle="Pipelines & Chains"
                      shiftRMeaning="Not bound on Pipelines list (use Cmd+R / Ctrl+R to refresh input)."
                      entries={[
                        {
                          shortcut: "Cmd/Ctrl+Shift+Enter",
                          action: "Paste pipeline result",
                          note: isPreviewHalted ? "Blocked (halted)" : availability.canPaste ? "Active" : "Unavailable",
                        },
                        {
                          shortcut: "Cmd/Ctrl+C",
                          action: "Copy pipeline result",
                          note: isPreviewHalted ? "Blocked (halted)" : "Active",
                        },
                        { shortcut: "Cmd/Ctrl+Enter", action: "View full / halted result" },
                        {
                          shortcut: "Cmd/Ctrl+Shift+E",
                          action: "Edit custom pipeline",
                          note: isCustom ? "Active" : "Starter preset (duplicate first)",
                        },
                        { shortcut: "Cmd/Ctrl+Shift+D", action: "Duplicate as custom pipeline" },
                        { shortcut: "Cmd/Ctrl+Shift+P", action: "Toggle preview pane" },
                      ]}
                      disabledReasons={[
                        ...(isPreviewHalted
                          ? ["Pipeline halted for manual confirmation; transfer & direct delivery are blocked."]
                          : []),
                        ...(requiresSigningKey ? ["Active step requires a signing key."] : []),
                      ]}
                    />,
                  )
                }
              />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List
      navigationTitle={`Pipelines & Chains · ${inputSourceLabel}`}
      onSelectionChange={(id) => setSelectedId(id ?? undefined)}
      isLoading={isLoading}
      isShowingDetail={showPreview}
      searchBarPlaceholder="Search saved pipelines and presets..."
      searchBarAccessory={
        <List.Dropdown tooltip="Input Source" value={source} onChange={(val) => setSource(val as InputSource)}>
          <List.Dropdown.Item title="Selected Text (fallback: Clipboard)" value="selection" icon={Icon.TextSelection} />
          <List.Dropdown.Item title="Clipboard" value="clipboard" icon={Icon.Clipboard} />
          <List.Dropdown.Item title="Custom Input" value="custom" icon={Icon.Pencil} />
        </List.Dropdown>
      }
    >
      {savedPipelines.length > 0 ? (
        <List.Section title="Saved Pipelines" subtitle={`${savedPipelines.length}`}>
          {savedPipelines.map((pipeline) => renderPipelineItem(pipeline, true))}
        </List.Section>
      ) : null}
      <List.Section title="Starter Presets" subtitle={`${STARTER_PIPELINES.length}`}>
        {STARTER_PIPELINES.map((pipeline) => renderPipelineItem(pipeline, false))}
      </List.Section>
    </List>
  );
}
