import {
  configureShortcut,
  getShortcutAvailability,
  pasteShortcut,
  regenerateShortcut,
  resetOptionListShortcut,
  shortcutHelpShortcut,
  togglePreviewShortcut,
  useAsInputShortcut,
  viewShortcut,
} from "./shortcuts";
import {
  Action,
  ActionPanel,
  Form,
  Icon,
  Keyboard,
  LaunchType,
  List,
  Toast,
  launchCommand,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { runDefinition } from "../lib/execute";
import {
  describeInputSource,
  requiresCompareSecondInput,
  resolveInputSourceKind,
  ResolvedInputSource,
  SelectedInputSource,
} from "../lib/inputSource";
import { estimateCommandOutputSize } from "../lib/outputEstimate";
import { PipelineStep, savedStep, needsSigningKey } from "../lib/pipelines";
import { ToolPreset } from "../lib/presets";
import { buildPreviewCacheKey, formatLineCharStats, getSmartSampleInput } from "../lib/preview";
import { getSafeFence } from "../lib/text";
import { buildColorPreviewMarkdown, describeColorOnBackgrounds } from "../lib/transforms/convert";
import { detectCodeLanguage } from "../lib/transforms/prettify";
import { CommandDefinition, CommandParameterDef, ExecutionResult } from "../lib/types";
import { CompareSettingsView } from "./CompareSettingsView";
import { ParameterForm } from "./ParameterForm";
import { ManagePresetsList, SavePresetForm } from "./PresetForms";
import { ResultView, buildManualConfirmationMarkdown, confirmManualResultAction } from "./ResultView";
import { ShortcutHelpView } from "./ShortcutHelpView";
import { SuspiciousPositionsView } from "./SuspiciousPositionsView";
import { commandNeedsInput, deliverResult, executeCommandDefinition, readInputAndClipboard } from "./executor";
import { getTransformSettings } from "./settings";
import {
  MAX_SLOT_ID,
  MIN_SLOT_ID,
  getSavedCommandParams,
  getSlotMetadataMap,
  getTextSlot,
  getToolPresets,
  resetCommandParams,
} from "./storage";

const MAX_PREVIEW_INPUT_CHARS = 2000;
const MAX_SUBTITLE_CHARS = 60;
const COUNT_OPTIONS = ["1", "5", "10", "25", "50", "100"];

interface OptionListViewProps {
  command: CommandDefinition;
  initialInput?: string;
  clipboardText?: string;
  inputSource?: SelectedInputSource;
  resolvedSource?: ResolvedInputSource;
  initialParams?: Record<string, string>;
  chainSteps?: PipelineStep[];
  onUseAsInput?: (text: string, params?: Record<string, string>) => void | boolean | Promise<void | boolean>;
  onExecuted?: (params?: Record<string, string>) => void;
}

interface OptionPreview {
  result?: ExecutionResult;
  subtitle: string;
  markdown: string;
  cacheKey: string;
}

function formatSingleLineSubtitle(text: string, isSample: boolean): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const clipped = firstLine.length > MAX_SUBTITLE_CHARS ? `${firstLine.slice(0, MAX_SUBTITLE_CHARS)}…` : firstLine;
  const label = clipped || "(empty)";
  return isSample ? `e.g. ${label}` : label;
}

function getDefaultParamValue(param: CommandParameterDef): string {
  if (param.defaultValue !== undefined) {
    return param.defaultValue;
  }
  if (param.type === "select") {
    return param.options?.[0]?.value ?? "";
  }
  return "";
}

export function OptionListView({
  command,
  initialInput,
  clipboardText,
  inputSource,
  resolvedSource,
  initialParams,
  chainSteps,
  onUseAsInput,
  onExecuted,
}: OptionListViewProps) {
  const { push, pop } = useNavigation();
  const hasInitialInput = initialInput !== undefined;

  const [inputText, setInputText] = useState<string>(initialInput ?? "");
  const [clipText, setClipText] = useState<string>(clipboardText ?? "");
  const [localResolvedSource, setLocalResolvedSource] = useState<ResolvedInputSource>(
    resolvedSource ?? (hasInitialInput ? "selection" : "empty"),
  );
  const [isLoading, setIsLoading] = useState<boolean>(!hasInitialInput);
  const [showPreview, setShowPreview] = useState<boolean>(true);
  const refreshSeqRef = useRef<number>(0);

  const effectiveResolvedSource = resolvedSource ?? localResolvedSource;
  const inputSourceKind = resolveInputSourceKind(inputSource, effectiveResolvedSource);
  const inputSourceLabel = describeInputSource(inputSourceKind, effectiveResolvedSource);

  const params = useMemo(() => command.parameters ?? [], [command]);
  const primary = useMemo(() => params.find((p) => p.type === "select" && (p.options?.length ?? 0) > 0), [params]);
  const secondary = useMemo(
    () => params.find((p) => p !== primary && p.type === "select" && (p.options?.length ?? 0) > 0),
    [params, primary],
  );
  const countParam = useMemo(
    () => (!secondary ? params.find((p) => p.name === "count" && p.type === "number") : undefined),
    [params, secondary],
  );
  const defaultExtraParams = useMemo(() => {
    const extras: Record<string, string> = {};
    for (const p of params) {
      if (p !== primary && p !== secondary && p !== countParam) {
        extras[p.name] = getDefaultParamValue(p);
      }
    }
    return extras;
  }, [params, primary, secondary, countParam]);

  const hasExtraParams = useMemo(
    () => params.some((p) => p !== primary && p !== secondary && p !== countParam),
    [params, primary, secondary, countParam],
  );

  const [secondaryVal, setSecondaryVal] = useState<string>(() => (secondary ? getDefaultParamValue(secondary) : ""));
  const [countVal, setCountVal] = useState<string>(() => {
    if (!countParam) {
      return "5";
    }
    const def = getDefaultParamValue(countParam);
    return COUNT_OPTIONS.includes(def) ? def : "5";
  });
  const [savedExtraParams, setSavedExtraParams] = useState<Record<string, string>>({});
  const [presets, setPresets] = useState<ToolPreset[]>([]);
  const [selectedItemId, setSelectedItemId] = useState<string | undefined>(undefined);
  const [regenNonce, setRegenNonce] = useState<number>(0);
  const restoredSelectionRef = useRef<boolean>(false);
  const userChangedSelectionRef = useRef<boolean>(false);
  const autoSelectedRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    void getToolPresets(command.id)
      .then((loaded) => {
        if (!cancelled) {
          setPresets(loaded);
        }
      })
      .catch(() => {
        // Non-fatal
      });
    return () => {
      cancelled = true;
    };
  }, [command.id]);

  const countOptions = useMemo(() => {
    if (COUNT_OPTIONS.includes(countVal)) {
      return COUNT_OPTIONS;
    }
    return [countVal, ...COUNT_OPTIONS];
  }, [countVal]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const saved = await getSavedCommandParams(command.id);
        if (cancelled || !saved) {
          return;
        }
        const extras: Record<string, string> = {};
        for (const p of params) {
          if (p !== primary && p !== secondary && p !== countParam && p.persist !== false) {
            if (Object.prototype.hasOwnProperty.call(saved, p.name) && typeof saved[p.name] === "string") {
              extras[p.name] = saved[p.name];
            }
          }
        }
        setSavedExtraParams(extras);
        if (secondary && saved[secondary.name] && secondary.options?.some((o) => o.value === saved[secondary.name])) {
          setSecondaryVal(saved[secondary.name]);
        }
        if (countParam && saved[countParam.name] && /^\d+$/.test(saved[countParam.name].trim())) {
          setCountVal(saved[countParam.name].trim());
        }
        if (
          !restoredSelectionRef.current &&
          primary &&
          saved[primary.name] &&
          primary.options?.some((o) => o.value === saved[primary.name])
        ) {
          restoredSelectionRef.current = true;
          setSelectedItemId(saved[primary.name]);
        }
      } catch {
        // Non-fatal
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [command.id, params, primary, secondary, countParam]);

  const effectiveSecondaryVal = useMemo(() => {
    if (!secondary) {
      return "";
    }
    if (secondary.options?.some((opt) => opt.value === secondaryVal)) {
      return secondaryVal;
    }
    return getDefaultParamValue(secondary);
  }, [secondary, secondaryVal]);

  const options = useMemo(() => primary?.options ?? [], [primary]);

  // For prettifyMinify, pre-select detected language when user hasn't manually changed selection.
  useEffect(() => {
    if (command.id !== "textPowerTools.prettifyMinify" || isLoading || userChangedSelectionRef.current) {
      return;
    }
    if (!inputText || !primary?.options) {
      return;
    }
    const detected = detectCodeLanguage(inputText);
    if (detected && primary.options.some((o) => o.value === detected)) {
      autoSelectedRef.current = detected;
      restoredSelectionRef.current = true;
      setSelectedItemId(detected);
    }
  }, [command.id, inputText, isLoading, primary]);

  const loadInput = useCallback(async () => {
    const seq = ++refreshSeqRef.current;
    setIsLoading(true);
    try {
      const {
        input,
        clipboard,
        resolvedSource: nextResolved,
      } = commandNeedsInput(command)
        ? await readInputAndClipboard()
        : { input: "", clipboard: "", resolvedSource: "empty" as const };
      if (seq !== refreshSeqRef.current) {
        return;
      }
      setInputText(input);
      setClipText(clipboard);
      setLocalResolvedSource(nextResolved);
    } finally {
      if (seq === refreshSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [command]);

  useEffect(() => {
    if (hasInitialInput) {
      return;
    }
    void loadInput();
    return () => {
      refreshSeqRef.current += 1;
    };
  }, [hasInitialInput, loadInput]);

  const buildParams = useCallback(
    (optValue: string): Record<string, string> => {
      const next: Record<string, string> = { ...defaultExtraParams, ...savedExtraParams, ...initialParams };
      if (primary) {
        next[primary.name] = optValue;
      }
      if (secondary) {
        next[secondary.name] = effectiveSecondaryVal;
      }
      if (countParam) {
        next[countParam.name] = countVal;
      }
      return next;
    },
    [
      defaultExtraParams,
      savedExtraParams,
      initialParams,
      primary,
      secondary,
      effectiveSecondaryVal,
      countParam,
      countVal,
    ],
  );

  async function handleResetToDefaults() {
    try {
      await resetCommandParams(command.id);
      setSavedExtraParams({});
      setSecondaryVal(secondary ? getDefaultParamValue(secondary) : "");
      if (countParam) {
        const def = getDefaultParamValue(countParam);
        setCountVal(COUNT_OPTIONS.includes(def) ? def : "5");
      }
      userChangedSelectionRef.current = false;
      setSelectedItemId(primary ? (primary.defaultValue ?? primary.options?.[0]?.value) : undefined);
      await showToast({ style: Toast.Style.Success, title: "Reset to defaults" });
    } catch (err) {
      await showFailureToast(err, { title: "Failed to reset parameters" });
    }
  }

  function applyPreset(preset: ToolPreset) {
    const extras: Record<string, string> = {};
    for (const p of params) {
      if (p !== primary && p !== secondary && p !== countParam && p.persist !== false) {
        if (Object.prototype.hasOwnProperty.call(preset.params, p.name)) {
          extras[p.name] = preset.params[p.name];
        }
      }
    }
    setSavedExtraParams(extras);
    if (
      secondary &&
      preset.params[secondary.name] &&
      secondary.options?.some((o) => o.value === preset.params[secondary.name])
    ) {
      setSecondaryVal(preset.params[secondary.name]);
    }
    if (countParam && preset.params[countParam.name] && /^\d+$/.test(preset.params[countParam.name].trim())) {
      setCountVal(preset.params[countParam.name].trim());
    }
    if (
      primary &&
      preset.params[primary.name] &&
      primary.options?.some((o) => o.value === preset.params[primary.name])
    ) {
      userChangedSelectionRef.current = true;
      restoredSelectionRef.current = true;
      setSelectedItemId(preset.params[primary.name]);
    }
    void showToast({ style: Toast.Style.Success, title: `Loaded preset: ${preset.name}` });
  }

  const activeOption = selectedItemId ?? options[0]?.value;
  const previews = useMemo(() => {
    void regenNonce;
    const map = new Map<string, OptionPreview>();
    const settings = getTransformSettings();

    for (const opt of options) {
      if (isLoading || opt.value !== activeOption) continue;
      const optParams = buildParams(opt.value);
      const secondInputRequired = requiresCompareSecondInput(
        command.id,
        optParams,
        inputSourceKind,
        effectiveResolvedSource,
      );
      const cacheKey = buildPreviewCacheKey({
        command,
        input: inputText,
        clipboard: clipText,
        savedParams: optParams,
        settings,
        secondInputRequired,
      });
      if (secondInputRequired) {
        map.set(opt.value, {
          subtitle: "Second input required",
          markdown: `### ${opt.title}\n\n**Second input required.** Clipboard is also the first input — choose a text slot or enter a second input in the form before comparing.`,
          cacheKey,
        });
        continue;
      }
      if (needsSigningKey({ commandId: command.id, params: optParams })) {
        map.set(opt.value, {
          subtitle: "Signing key required",
          markdown: "Run this option to enter the signing key.",
          cacheKey,
        });
        continue;
      }
      if (command.kind !== "transform" && command.kind !== "generate") {
        map.set(opt.value, {
          subtitle: "",
          markdown: `### ${opt.title}\n\n\`${command.id}\``,
          cacheKey,
        });
        continue;
      }

      const isSample = command.kind === "transform" && inputText === "";
      const sampleText = isSample ? getSmartSampleInput(command, opt.value, effectiveSecondaryVal) : "";
      const baseInput = isSample ? sampleText : inputText;
      const isTruncated = command.kind === "transform" && baseInput.length > MAX_PREVIEW_INPUT_CHARS;
      const previewInput = isTruncated ? baseInput.slice(0, MAX_PREVIEW_INPUT_CHARS) : baseInput;
      const sourceLine =
        command.kind === "transform"
          ? `**Input Source:** ${isSample ? "Sample" : inputSourceLabel} (${formatLineCharStats(baseInput)})`
          : "";

      try {
        const res = runDefinition(command, {
          input: previewInput,
          clipboard: clipText,
          params: optParams,
          settings,
        });
        const subtitle = formatSingleLineSubtitle(res.output, isSample);
        const isOutputTruncated = res.output.length > 600;
        const outPreview = isOutputTruncated ? `${res.output.slice(0, 600)}…` : res.output;
        const fence = getSafeFence(outPreview);
        const truncatedLabel = [
          isTruncated ? `input first ${MAX_PREVIEW_INPUT_CHARS} chars` : "",
          isOutputTruncated ? `output first 600 chars` : "",
        ]
          .filter(Boolean)
          .join(", ");
        const note = isSample
          ? `_Sample — input: \`${sampleText.replace(/\r?\n/g, " ")}\`${truncatedLabel ? ` (${truncatedLabel})` : ""}_`
          : truncatedLabel
            ? `_Preview (${truncatedLabel})_`
            : "_Full Result_";
        const outTotalLines = res.output === "" ? 0 : res.output.split(/\r?\n/).length;
        const outShownLines = outPreview === "" ? 0 : outPreview.split(/\r?\n/).length;
        const coverageNote = isOutputTruncated
          ? `Showing ${outShownLines} of ${outTotalLines} lines (${outPreview.length} of ${res.output.length} chars)`
          : isTruncated
            ? `Input truncated to first ${MAX_PREVIEW_INPUT_CHARS} of ${baseInput.length} chars`
            : "";
        const estimate = estimateCommandOutputSize(command, baseInput, optParams);
        const estimateNote = estimate
          ? estimate.warning
            ? `> **Output Estimate:** ${estimate.warning}`
            : `**Estimated Output:** ${estimate.exact ? "" : "~"}${estimate.bytes.toLocaleString("en-US")} bytes · ${estimate.lines.toLocaleString("en-US")} ${estimate.lines === 1 ? "line" : "lines"}`
          : "";
        const manualConfirmationNote = buildManualConfirmationMarkdown(res);
        const warningNote = manualConfirmationNote || (res.warning ? `> **Warning:** ${res.warning}` : "");
        let colorNote = "";
        if (command.id === "textPowerTools.convertColor") {
          const desc = describeColorOnBackgrounds(baseInput);
          if (desc) {
            const alphaLabel = desc.hasAlpha ? `${desc.alpha} (translucent)` : "1 (opaque)";
            const lightWcag = desc.onLight.wcagAAA ? "AAA" : desc.onLight.wcagAA ? "AA" : "Below AA";
            const darkWcag = desc.onDark.wcagAAA ? "AAA" : desc.onDark.wcagAA ? "AA" : "Below AA";
            colorNote = [
              buildColorPreviewMarkdown(baseInput),
              `**Color Info (${desc.token}):** Alpha \`${alphaLabel}\``,
              `- Light (\`#ffffff\`): \`${desc.onLight.compositedHex}\` · Contrast \`${desc.onLight.contrastRatio}:1\` (${lightWcag})`,
              `- Dark (\`#000000\`): \`${desc.onDark.compositedHex}\` · Contrast \`${desc.onDark.contrastRatio}:1\` (${darkWcag})`,
            ]
              .filter(Boolean)
              .join("\n\n");
          }
        }
        const reportNote = res.report ? `**Changes before applying:**\n\`\`\`text\n${res.report}\n\`\`\`` : "";
        const markdown = [
          `### ${opt.title}`,
          sourceLine,
          note,
          coverageNote ? `**Coverage:** ${coverageNote}` : "",
          estimateNote,
          warningNote,
          `${fence}text\n${outPreview || "(empty)"}\n${fence}`,
          reportNote,
          colorNote,
        ]
          .filter(Boolean)
          .join("\n\n");
        map.set(opt.value, { subtitle, markdown, result: isSample || isTruncated ? undefined : res, cacheKey });
      } catch (err) {
        const message = isTruncated
          ? "Preview limited. View the full result to validate the input."
          : err instanceof Error
            ? err.message
            : String(err);
        map.set(opt.value, {
          subtitle: message,
          markdown: `### ${opt.title}\n\n${isTruncated ? "" : "**Preview Error:** "}${message}`,
          cacheKey,
        });
      }
    }
    return map;
  }, [
    command,
    options,
    inputText,
    clipText,
    effectiveSecondaryVal,
    buildParams,
    regenNonce,
    activeOption,
    isLoading,
    inputSourceKind,
    effectiveResolvedSource,
    inputSourceLabel,
  ]);

  const handleUseAsInput = async (
    text: string,
    execParams: Record<string, string>,
    popsBeforeCallback: number,
  ): Promise<boolean> => {
    if (onUseAsInput) {
      for (let i = 0; i < popsBeforeCallback; i++) {
        pop();
      }
      const res = await onUseAsInput(text, execParams);
      return res !== false;
    }
    try {
      await launchCommand({
        name: "index",
        type: LaunchType.UserInitiated,
        context: {
          initialInput: text,
          initialChainInput: inputText,
          chainSteps: [savedStep({ commandId: command.id, params: execParams })],
        },
      });
      return true;
    } catch (err) {
      await showFailureToast(err, { title: "Failed to open Text Power Tools" });
      return false;
    }
  };

  function inspectLocations() {
    push(<SuspiciousPositionsView command={command} input={inputText} chainSteps={chainSteps} />);
  }

  async function openCompareSecondInputPicker(optValue: string, mode: "detail" | "paste" | "copy" | "useAsInput") {
    const slotIds = Array.from({ length: MAX_SLOT_ID - MIN_SLOT_ID + 1 }, (_, i) => MIN_SLOT_ID + i);
    const [slotContents, slotMeta] = await Promise.all([
      Promise.all(slotIds.map(async (id) => ({ id, content: await getTextSlot(id) }))),
      getSlotMetadataMap().catch(() => ({})),
    ]);
    const nonEmptySlots = slotContents.filter((s) => s.content.length > 0);
    push(
      <List
        navigationTitle="Choose Second Input to Compare"
        searchBarPlaceholder="Pick a text slot or enter manually..."
      >
        <List.Item
          title="Enter Second Input in Form"
          subtitle="Clipboard is also the first input — type or paste the second text"
          icon={Icon.Pencil}
          actions={
            <ActionPanel>
              <Action
                title="Open Form"
                icon={Icon.Gear}
                onAction={() => {
                  pop();
                  openParameterForm(optValue);
                }}
              />
            </ActionPanel>
          }
        />
        {nonEmptySlots.map((slot) => {
          const metaName = (slotMeta as Record<string, { name?: string }>)[String(slot.id)]?.name;
          const label = metaName ? `Slot ${slot.id} · ${metaName}` : `Slot ${slot.id}`;
          return (
            <List.Item
              key={`cmp-slot-${slot.id}`}
              title={`Compare with ${label}`}
              subtitle={slot.content.split(/\r?\n/, 1)[0]?.slice(0, 60)}
              icon={Icon.Tray}
              actions={
                <ActionPanel>
                  <Action
                    title={`Compare with ${label}`}
                    icon={Icon.Switch}
                    onAction={() => {
                      pop();
                      void runOption(optValue, mode, { secondInput: slot.content });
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

  async function runOption(
    optValue: string,
    mode: "detail" | "paste" | "copy" | "useAsInput",
    extraParams?: Record<string, string>,
  ) {
    if (isLoading) return;
    const execParams = { ...buildParams(optValue), ...(extraParams ?? {}) };
    if (requiresCompareSecondInput(command.id, execParams, inputSourceKind, effectiveResolvedSource)) {
      await openCompareSecondInputPicker(optValue, mode);
      return;
    }
    if (needsSigningKey({ commandId: command.id, params: execParams })) return openParameterForm(optValue);
    if (command.kind === "transform" && !inputText) return openCustomInputEditor();
    try {
      const settings = getTransformSettings();
      const expectedCacheKey = buildPreviewCacheKey({
        command,
        input: inputText,
        clipboard: clipText,
        savedParams: execParams,
        settings,
        secondInputRequired: false,
      });
      const cachedPreview = extraParams ? undefined : previews.get(optValue);
      const validCachedResult =
        cachedPreview && cachedPreview.cacheKey === expectedCacheKey ? cachedPreview.result : undefined;

      if (
        (command.kind === "transform" || command.kind === "generate") &&
        (mode === "paste" || mode === "copy" || mode === "useAsInput")
      ) {
        const preflight =
          validCachedResult ??
          runDefinition(command, {
            input: inputText,
            clipboard: clipText,
            params: execParams,
            settings,
          });
        if (preflight.requiresManualConfirmation) {
          const actionLabel = mode === "useAsInput" ? "use as input" : mode;
          const confirmed = await confirmManualResultAction(preflight, actionLabel);
          if (!confirmed) {
            return;
          }
        }
        const res = await executeCommandDefinition(command, execParams, inputText, clipText, {
          chainSteps,
          preview: preflight,
        });
        onExecuted?.(execParams);
        if (mode === "useAsInput") {
          await handleUseAsInput(res.output, execParams, 0);
          return;
        }
        if (res.sideEffectOnly) {
          await deliverResult(command, res, "copy", { useHUD: false });
          return;
        }
        await deliverResult(command, res, mode, { useHUD: true });
        return;
      }

      const res = await executeCommandDefinition(command, execParams, inputText, clipText, {
        chainSteps,
        preview: validCachedResult,
      });
      onExecuted?.(execParams);
      if (res.sideEffectOnly) {
        await deliverResult(command, res, "copy", { useHUD: false });
        return;
      }
      const nextChain = chainSteps ? [...chainSteps, { commandId: command.id, params: execParams }] : undefined;
      push(
        <ResultView
          command={command}
          result={res}
          input={command.kind === "generate" ? undefined : inputText}
          inputSourceLabel={command.kind === "generate" ? undefined : inputSourceLabel}
          statusLabel={res.requiresManualConfirmation ? "Manual Review Required" : "Full Result"}
          chainSteps={nextChain}
          onUseAsInput={(text) => handleUseAsInput(text, execParams, 1)}
        />,
      );
    } catch (err) {
      await showFailureToast(err, { title: "Command failed" });
    }
  }

  function openParameterForm(optValue: string) {
    const prefilled = buildParams(optValue);
    let lastFormParams = prefilled;
    push(
      <ParameterForm
        command={command}
        navigationTitle={command.title}
        initialInput={inputText}
        inputSourceLabel={inputSourceLabel}
        initialParams={prefilled}
        chainSteps={chainSteps}
        onExecute={async (formParams, override) => {
          if (requiresCompareSecondInput(command.id, formParams, inputSourceKind, effectiveResolvedSource)) {
            throw new Error("Enter a second input or choose a text slot; clipboard is also the first input.");
          }
          lastFormParams = savedStep({ commandId: command.id, params: formParams }).params;
          const res = await executeCommandDefinition(command, formParams, override ?? inputText, clipText, {
            chainSteps,
          });
          onExecuted?.(savedStep({ commandId: command.id, params: formParams }).params);
          return res;
        }}
        onUseAsInput={(text) => handleUseAsInput(text, lastFormParams, 2)}
      />,
    );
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
                setInputText(values.text ?? "");
                pop();
              }}
            />
          </ActionPanel>
        }
      >
        <Form.TextArea
          id="text"
          title="Input Text"
          placeholder="Enter or paste text to transform..."
          defaultValue={inputText}
        />
      </Form>,
    );
  }

  if (!primary) {
    return (
      <ParameterForm
        command={command}
        navigationTitle={command.title}
        initialInput={inputText}
        inputSourceLabel={inputSourceLabel}
        chainSteps={chainSteps}
        onExecute={async (formParams, override) => {
          if (requiresCompareSecondInput(command.id, formParams, inputSourceKind, effectiveResolvedSource)) {
            throw new Error("Enter a second input or choose a text slot; clipboard is also the first input.");
          }
          const res = await executeCommandDefinition(command, formParams, override ?? inputText, clipText, {
            chainSteps,
          });
          onExecuted?.(savedStep({ commandId: command.id, params: formParams }).params);
          return res;
        }}
        onUseAsInput={onUseAsInput ? (text) => handleUseAsInput(text, {}, 2) : undefined}
      />
    );
  }

  return (
    <List
      navigationTitle={`${command.title} · ${inputSourceLabel}`}
      isLoading={isLoading}
      isShowingDetail={showPreview}
      selectedItemId={selectedItemId}
      onSelectionChange={(id) => {
        if (id) {
          restoredSelectionRef.current = true;
          if (autoSelectedRef.current !== undefined && id !== autoSelectedRef.current) {
            userChangedSelectionRef.current = true;
          } else if (autoSelectedRef.current === undefined && selectedItemId !== undefined && id !== selectedItemId) {
            userChangedSelectionRef.current = true;
          }
          setSelectedItemId(id);
        }
      }}
      searchBarPlaceholder={`Select ${primary.label.toLowerCase()}...`}
      searchBarAccessory={
        secondary ? (
          <List.Dropdown tooltip={secondary.label} value={effectiveSecondaryVal} onChange={setSecondaryVal}>
            <List.Dropdown.Section title={secondary.label}>
              {(secondary.options ?? []).map((opt) => (
                <List.Dropdown.Item key={opt.value} value={opt.value} title={opt.title} />
              ))}
            </List.Dropdown.Section>
          </List.Dropdown>
        ) : countParam ? (
          <List.Dropdown tooltip="Count" value={countVal} onChange={setCountVal}>
            <List.Dropdown.Section title="Count">
              {countOptions.map((n) => (
                <List.Dropdown.Item key={n} value={n} title={`${n} item${n === "1" ? "" : "s"}`} />
              ))}
            </List.Dropdown.Section>
          </List.Dropdown>
        ) : undefined
      }
    >
      {options.map((opt) => {
        const preview = previews.get(opt.value);
        const values = buildParams(opt.value);
        const requiresSigningKey = needsSigningKey({ commandId: command.id, params: values });
        const availability = getShortcutAvailability({
          requiresSigningKey,
          copyOnly: preview?.result?.copyOnly,
          copyTarget: values.target === "copy",
          missingRequired: params.some((p) => p.required && !values[p.name]),
          hasInput: command.kind !== "transform" || !!inputText,
          isTransform: command.kind === "transform",
        });
        const canRun = !isLoading && availability.canCopy;
        return (
          <List.Item
            key={opt.value}
            id={opt.value}
            title={opt.title}
            subtitle={showPreview ? undefined : preview?.subtitle}
            keywords={[opt.title, opt.value, command.title]}
            detail={showPreview ? <List.Item.Detail markdown={preview?.markdown ?? ""} /> : undefined}
            actions={
              <ActionPanel>
                {canRun ? (
                  <>
                    {availability.canPaste && (
                      <Action
                        title="Paste Result"
                        shortcut={pasteShortcut}
                        icon={Icon.Document}
                        onAction={() => void runOption(opt.value, "paste")}
                      />
                    )}
                    <Action
                      title="Copy Result to Clipboard"
                      icon={Icon.Clipboard}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                      onAction={() => void runOption(opt.value, "copy")}
                    />
                    <Action
                      title="View Full Result"
                      icon={Icon.Eye}
                      shortcut={viewShortcut}
                      onAction={() => void runOption(opt.value, "detail")}
                    />
                    <Action
                      title="Use Result as Input"
                      icon={Icon.ArrowClockwise}
                      shortcut={useAsInputShortcut}
                      onAction={() => void runOption(opt.value, "useAsInput")}
                    />
                  </>
                ) : null}
                <Action
                  title={hasExtraParams ? "Configure All Parameters" : "Configure in Form"}
                  icon={Icon.Gear}
                  shortcut={configureShortcut}
                  onAction={() => openParameterForm(opt.value)}
                />
                {options.length >= 2 && (command.kind === "transform" || command.kind === "generate") ? (
                  <Action
                    title="Compare Two Settings"
                    icon={Icon.Switch}
                    onAction={() => {
                      const altOpt = options.find((o) => o.value !== opt.value) ?? options[0];
                      push(
                        <CompareSettingsView
                          command={command}
                          input={inputText}
                          clipboard={clipText}
                          initialParamsA={buildParams(opt.value)}
                          initialParamsB={buildParams(altOpt.value)}
                        />,
                      );
                    }}
                  />
                ) : null}
                <Action
                  title="Shortcut Help"
                  icon={Icon.QuestionMarkCircle}
                  shortcut={shortcutHelpShortcut}
                  onAction={() =>
                    push(
                      <ShortcutHelpView
                        screenTitle={command.title}
                        shiftRMeaning={
                          command.kind === "generate"
                            ? "Regenerate preview (generate command)."
                            : "Not bound on transform option lists (use Cmd+Opt+R / Ctrl+Alt+R to reset defaults)."
                        }
                        entries={[
                          {
                            shortcut: "Cmd/Ctrl+Shift+Enter",
                            action: "Paste result",
                            note: availability.canPaste ? "Active" : "Unavailable",
                          },
                          {
                            shortcut: "Cmd/Ctrl+C",
                            action: "Copy result",
                            note: availability.canCopy ? "Active" : "Unavailable",
                          },
                          { shortcut: "Cmd/Ctrl+Enter", action: "View full result" },
                          { shortcut: "Cmd/Ctrl+Shift+U", action: "Use result as input" },
                          { shortcut: "Cmd/Ctrl+G", action: "Configure all parameters" },
                          { shortcut: "Cmd/Ctrl+Opt+R", action: "Reset to defaults" },
                          ...(command.kind === "generate"
                            ? [{ shortcut: "Cmd/Ctrl+Shift+R", action: "Regenerate preview" }]
                            : []),
                        ]}
                        disabledReasons={[
                          ...(requiresSigningKey ? ["Signing key required before running directly."] : []),
                          ...(preview?.result?.copyOnly ? ["Paste is disabled for copy-only results."] : []),
                          ...(command.kind === "transform" && !inputText
                            ? ["Input is empty; enter custom input to run."]
                            : []),
                        ]}
                      />,
                    )
                  }
                />
                {command.id === "textPowerTools.inspectText" ? (
                  <Action
                    title="Inspect Suspicious Positions"
                    icon={Icon.MagnifyingGlass}
                    onAction={inspectLocations}
                  />
                ) : null}
                <ActionPanel.Submenu title="Named Presets" icon={Icon.Bookmark}>
                  <Action
                    title="Save Current as Preset"
                    icon={Icon.Plus}
                    onAction={() =>
                      push(
                        <SavePresetForm
                          command={command}
                          params={buildParams(opt.value)}
                          onSaved={(updated) => setPresets(updated)}
                        />,
                      )
                    }
                  />
                  {presets.length > 0 ? (
                    <ActionPanel.Section title="Load Preset">
                      {presets.map((preset) => (
                        <Action
                          key={preset.id}
                          title={`Load: ${preset.name}`}
                          icon={Icon.Download}
                          onAction={() => applyPreset(preset)}
                        />
                      ))}
                    </ActionPanel.Section>
                  ) : null}
                  <Action
                    title="Manage Presets"
                    icon={Icon.List}
                    onAction={() =>
                      push(
                        <ManagePresetsList
                          command={command}
                          onLoadPreset={applyPreset}
                          onPresetsChanged={(updated) => setPresets(updated)}
                        />,
                      )
                    }
                  />
                </ActionPanel.Submenu>
                <Action
                  title={showPreview ? "Hide Preview" : "Show Preview"}
                  icon={Icon.Sidebar}
                  shortcut={togglePreviewShortcut}
                  onAction={() => setShowPreview((prev) => !prev)}
                />
                {command.kind === "generate" ? (
                  <Action
                    title="Regenerate Preview"
                    icon={Icon.ArrowClockwise}
                    shortcut={regenerateShortcut}
                    onAction={() => setRegenNonce((n) => n + 1)}
                  />
                ) : null}
                <Action
                  title="Edit Custom Input"
                  icon={Icon.Pencil}
                  shortcut={Keyboard.Shortcut.Common.Edit}
                  onAction={openCustomInputEditor}
                />
                <Action
                  title="Reset to Defaults"
                  icon={Icon.RotateAntiClockwise}
                  shortcut={resetOptionListShortcut}
                  onAction={() => void handleResetToDefaults()}
                />
                <Action
                  title="Refresh Input"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={() => void loadInput()}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
