import { getInputSuggestionsWithReasons } from "../lib/suggestions";
import {
  configureShortcut,
  favoriteShortcut,
  getShortcutAvailability,
  pasteShortcut,
  pinShortcuts,
  recentOutputsShortcut,
  repeatLastShortcut,
  shortcutHelpShortcut,
  toggleDiffShortcut,
  toggleLayoutShortcut,
  togglePreviewShortcut,
  toggleSavedFilterShortcut,
  undoChainShortcut,
  viewShortcut,
} from "./shortcuts";
import {
  Action,
  ActionPanel,
  Alert,
  Detail,
  Form,
  Grid,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { ReactElement, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getStaticCommandSample } from "../lib/commandSamples";
import {
  CommandBrowserCommands,
  buildUnifiedSearchSections,
  findCommandIdForItemId,
  getPinSlotBadge,
  normalizeCommandSections,
  resolveSelectedItemId,
} from "../lib/commandSections";
import { formatUnifiedDiff } from "../lib/diff";
import { COMMAND_ICONS, formatStatusBadgeText } from "../lib/icons";
import {
  describeInputSource,
  describeResolvedInputSource,
  requiresCompareSecondInput,
  ResolvedInputSource,
  SelectedInputSource,
} from "../lib/inputSource";
import { PipelineDefinition, PipelineStep, needsSigningKey, runPipeline, savedStep } from "../lib/pipelines";
import { ToolPreset } from "../lib/presets";
import { buildCommandPreview, buildPreviewCacheKey, CommandPreviewResult } from "../lib/preview";
import { SavedCommandParamsMap, resolveEffectiveParams } from "../lib/stickyParams";
import { getInputStats, getSafeFence } from "../lib/text";
import { CATEGORY_LABELS, CommandCategoryId, CommandDefinition } from "../lib/types";
import { CommandUsageMap, rankRecentCommands } from "../lib/usage";
import { SENSITIVE_HISTORY_SKIP_IDS } from "../lib/outputHistory";
import { ParameterForm } from "./ParameterForm";
import { RecentOutputsView } from "./RecentOutputsView";
import { ResultView } from "./ResultView";
import { SavePipelineForm } from "./SavePipelineForm";
import { ShortcutHelpView } from "./ShortcutHelpView";
import { deliverResult, executeCommandDefinition, readInputAndClipboard } from "./executor";
import { getBrowserLayout, getGridColumns, getTransformSettings } from "./settings";
import {
  LastOperation,
  MAX_SLOT_ID,
  MIN_SLOT_ID,
  clearCommandUsage,
  getAllSavedCommandParams,
  getCommandUsage,
  getBrowserLayoutOverride,
  getFavoriteCommands,
  getLastOperation,
  getPrivateIds,
  getSavedPipelines,
  getSlotMetadataMap,
  getTextSlot,
  getToolPresets,
  moveFavoriteCommand,
  setBrowserLayoutOverride,
  toggleFavoriteCommand,
  togglePrivateId,
} from "./storage";

type InputSource = SelectedInputSource;

export interface CommandBrowserCustomViews {
  renderOptionList?: (props: {
    command: CommandDefinition;
    initialInput: string;
    clipboardText: string;
    inputSource?: SelectedInputSource;
    resolvedSource?: ResolvedInputSource;
    initialParams?: Record<string, string>;
    chainSteps: PipelineStep[];
    onExecuted: (params?: Record<string, string>) => void;
    onUseAsInput: (text: string, params?: Record<string, string>) => void;
  }) => ReactElement;
  renderConvertCase?: (props: {
    command: CommandDefinition;
    initialInput: string;
    chainSteps: PipelineStep[];
    onExecuted: (params?: Record<string, string>) => void;
    onUseAsInput: (text: string) => void;
  }) => ReactElement;
  renderRegexTester?: (props: {
    chainSteps: PipelineStep[];
    command: CommandDefinition;
    initialInput: string;
    onExecuted: () => void;
    onUseAsInput: (text: string, params: Record<string, string>) => void;
  }) => ReactElement;
  renderTextSlots?: (props: { initialInput: string }) => ReactElement;
}

export type { CommandBrowserCommands, CommandBrowserSection } from "../lib/commandSections";

interface CommandBrowserProps {
  commands: CommandBrowserCommands;
  isAllCommandsView?: boolean;
  initialInput?: string;
  initialChainSteps?: PipelineStep[];
  initialChainInput?: string;
  customViews?: CommandBrowserCustomViews;
}

function getCategoryIcon(category: CommandCategoryId): Icon {
  switch (category) {
    case "Count":
      return Icon.BarChart;
    case "Sort":
      return Icon.ArrowUpCircle;
    case "ChangeCase":
      return Icon.Text;
    case "PrettifyMinify":
      return Icon.CodeBlock;
    case "Sanitize":
      return Icon.Trash;
    case "Extract":
      return Icon.MagnifyingGlass;
    case "Filter":
      return Icon.Filter;
    case "Convert":
      return Icon.Switch;
    case "Format":
      return Icon.AppWindowGrid3x3;
    case "JoinSplit":
      return Icon.Link;
    case "EncodeDecode":
      return Icon.Code;
    case "Generate":
      return Icon.Wand;
    case "TextSlots":
      return Icon.Tray;
  }
}

function isOptionListCommand(cmd: CommandDefinition): boolean {
  return (
    cmd.customView === "optionList" &&
    Boolean(cmd.parameters?.some((p) => p.type === "select" && (p.options?.length ?? 0) > 0))
  );
}

function getPrimarySelectOptionCount(cmd: CommandDefinition): number {
  const primary = cmd.parameters?.find((p) => p.type === "select" && (p.options?.length ?? 0) > 0);
  return primary?.options?.length ?? 0;
}

export interface ChainUndoEntry {
  previousText: string;
  previousStepCount: number;
}

export interface ChainSessionState {
  steps: PipelineStep[];
  originInput: string | null;
  undoStack: ChainUndoEntry[];
  currentText: string;
}

export function createInitialChainState(
  initialInput: string | undefined,
  initialChainSteps: readonly PipelineStep[] | undefined,
  initialChainInput: string | undefined,
): ChainSessionState {
  const hasInitialChain = Boolean(initialChainSteps && initialChainSteps.length > 0);
  const steps = hasInitialChain ? (initialChainSteps ?? []).map(savedStep) : [];
  const originInput = hasInitialChain && initialChainInput !== undefined ? initialChainInput : null;
  const undoStack: ChainUndoEntry[] =
    hasInitialChain && initialChainInput !== undefined
      ? [{ previousText: initialChainInput, previousStepCount: 0 }]
      : [];
  return {
    steps,
    originInput,
    undoStack,
    currentText: initialInput ?? "",
  };
}

export function pushChainStepState(state: ChainSessionState, nextText: string, step: PipelineStep): ChainSessionState {
  const previousText = state.currentText;
  const previousStepCount = state.steps.length;
  return {
    steps: [...state.steps, savedStep(step)],
    originInput: previousStepCount === 0 ? previousText : state.originInput,
    undoStack: [...state.undoStack, { previousText, previousStepCount }],
    currentText: nextText,
  };
}

export function undoChainStepState(state: ChainSessionState): {
  nextState: ChainSessionState;
  undoneSteps: PipelineStep[];
  restoredText: string | undefined;
} {
  if (state.steps.length === 0 || state.undoStack.length === 0) {
    return { nextState: state, undoneSteps: [], restoredText: undefined };
  }
  const entry = state.undoStack[state.undoStack.length - 1];
  const clampedCount = Math.max(0, Math.min(entry.previousStepCount, state.steps.length));
  const remaining = state.steps.slice(0, clampedCount);
  const undoneSteps = state.steps.slice(clampedCount);
  const nextStack = state.undoStack.slice(0, -1);
  return {
    nextState: {
      steps: remaining,
      originInput: remaining.length === 0 ? null : state.originInput,
      undoStack: nextStack,
      currentText: entry.previousText,
    },
    undoneSteps,
    restoredText: entry.previousText,
  };
}

export function formatUndoChainActionTitle(
  steps: readonly PipelineStep[],
  undoStack: readonly ChainUndoEntry[],
): string {
  if (undoStack.length === 0) {
    return "Undo Last Chain Step";
  }
  const top = undoStack[undoStack.length - 1];
  const undoneCount = Math.max(0, steps.length - Math.max(0, Math.min(top.previousStepCount, steps.length)));
  if (undoneCount > 1) {
    return `Undo Transferred Pipeline (${undoneCount} steps)`;
  }
  return "Undo Last Chain Step";
}

function formatChainTrail(
  steps: readonly PipelineStep[],
  commandsById: ReadonlyMap<string, CommandDefinition>,
): string {
  const titleOf = (step: PipelineStep) => {
    const title = commandsById.get(step.commandId)?.title ?? step.commandId;
    return step.enabled === false ? `${title} (off)` : title;
  };
  if (steps.length <= 2) {
    return steps.map(titleOf).join(" → ");
  }
  return `${titleOf(steps[0])} → … → ${titleOf(steps[steps.length - 1])}`;
}

export function CommandBrowser({
  commands,
  isAllCommandsView = false,
  initialInput,
  initialChainSteps,
  initialChainInput,
  customViews,
}: CommandBrowserProps) {
  const { push, pop } = useNavigation();
  const hasInitialInput = initialInput !== undefined;
  const initialChainRef = useRef<ChainSessionState | null>(null);
  if (initialChainRef.current === null) {
    initialChainRef.current = createInitialChainState(initialInput, initialChainSteps, initialChainInput);
  }
  const [source, setSource] = useState<InputSource>(hasInitialInput ? "custom" : "selection");
  const [resolvedSource, setResolvedSource] = useState<ResolvedInputSource>(hasInitialInput ? "selection" : "empty");
  const [inputText, setInputText] = useState<string>(initialInput ?? "");
  const [clipboardText, setClipboardText] = useState<string>("");
  const [customText, setCustomText] = useState<string>(initialInput ?? "");
  const [isLoading, setIsLoading] = useState<boolean>(!hasInitialInput);
  const [usage, setUsage] = useState<CommandUsageMap>({});
  const [favorites, setFavorites] = useState<string[]>([]);
  const [savedParamsMap, setSavedParamsMap] = useState<SavedCommandParamsMap>({});
  const [lastOperation, setLastOperation] = useState<LastOperation | null>(null);
  const [chainSteps, setChainSteps] = useState<PipelineStep[]>(initialChainRef.current.steps);
  const [chainOriginInput, setChainOriginInput] = useState<string | null>(initialChainRef.current.originInput);
  const [chainUndoStack, setChainUndoStack] = useState<ChainUndoEntry[]>(initialChainRef.current.undoStack);
  const [showListPreview, setShowListPreview] = useState<boolean>(false);
  const [selectedItemKey, setSelectedItemKey] = useState<string | null>(null);
  const [savedOnly, setSavedOnly] = useState<boolean>(false);
  const [layoutOverride, setLayoutOverride] = useState<"grid" | "list" | null>(null);
  const layoutTouchedRef = useRef(false);
  const [savedPresets, setSavedPresets] = useState<ToolPreset[]>([]);
  const [savedPipelines, setSavedPipelines] = useState<PipelineDefinition[]>([]);

  const browserLayout = layoutOverride ?? getBrowserLayout();
  const gridColumns = getGridColumns();

  const lastExecutedStepRef = useRef<PipelineStep | null>(null);
  const normalizedSections = useMemo(() => normalizeCommandSections(commands), [commands]);
  const allCommands = useMemo(() => normalizedSections.flatMap((section) => section.commands), [normalizedSections]);
  const commandsById = useMemo(() => new Map(allCommands.map((cmd) => [cmd.id, cmd])), [allCommands]);

  const [privateIds, setPrivateIds] = useState<string[]>([]);
  useEffect(() => {
    void getPrivateIds()
      .then(setPrivateIds)
      .catch((error) => showFailureToast(error, { title: "Cannot load privacy settings" }));
  }, []);
  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);

  const favoriteCommands = useMemo(() => {
    if (!isAllCommandsView || favorites.length === 0) {
      return [];
    }
    const pinned: CommandDefinition[] = [];
    for (const id of favorites) {
      const cmd = commandsById.get(id);
      if (cmd) {
        pinned.push(cmd);
      }
    }
    return pinned;
  }, [isAllCommandsView, commandsById, favorites]);

  const recentCommands = useMemo(
    () => (isAllCommandsView ? rankRecentCommands(allCommands, usage) : []),
    [isAllCommandsView, allCommands, usage],
  );

  const refreshUsage = useCallback(async () => {
    try {
      setUsage(await getCommandUsage());
    } catch {
      // Non-fatal
    }
  }, []);

  const refreshFavorites = useCallback(async () => {
    try {
      setFavorites(await getFavoriteCommands());
    } catch {
      // Non-fatal
    }
  }, []);

  const refreshSavedParams = useCallback(async () => {
    try {
      setSavedParamsMap(await getAllSavedCommandParams());
    } catch {
      // Non-fatal
    }
  }, []);

  const refreshLastOperation = useCallback(async () => {
    try {
      setLastOperation(await getLastOperation());
    } catch {
      // Non-fatal
    }
  }, []);

  const refreshSavedItems = useCallback(async () => {
    try {
      const [presets, pipelines] = await Promise.all([getToolPresets(), getSavedPipelines()]);
      setSavedPresets(presets);
      setSavedPipelines(pipelines);
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    void refreshFavorites();
    void refreshSavedParams();
    void refreshLastOperation();
    void refreshSavedItems();
    if (isAllCommandsView) {
      void refreshUsage();
    }
  }, [isAllCommandsView, refreshFavorites, refreshSavedParams, refreshLastOperation, refreshSavedItems, refreshUsage]);

  useEffect(() => {
    let cancelled = false;
    void getBrowserLayoutOverride()
      .then((storedLayout) => {
        if (!cancelled && !layoutTouchedRef.current && storedLayout) {
          setLayoutOverride(storedLayout);
        }
      })
      .catch(() => {
        // Fall back to the Raycast preference if the stored layout cannot be read.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function handleToggleLayout() {
    const nextLayout = browserLayout === "grid" ? "list" : "grid";
    layoutTouchedRef.current = true;
    setLayoutOverride(nextLayout);
    void setBrowserLayoutOverride(nextLayout).catch((error) => {
      void showFailureToast(error, { title: "Failed to save layout preference" });
    });
  }

  const handleToggleFavorite = useCallback(async (commandId: string) => {
    try {
      setFavorites(await toggleFavoriteCommand(commandId));
    } catch (err) {
      await showFailureToast(err, { title: "Failed to update favorites" });
    }
  }, []);

  const handleMoveFavorite = useCallback(async (commandId: string, direction: "up" | "down") => {
    try {
      const next = await moveFavoriteCommand(commandId, direction);
      setFavorites(next);
      const idx = next.indexOf(commandId);
      if (idx >= 0) {
        await showToast({ style: Toast.Style.Success, title: `Moved to ${getPinSlotBadge(idx)}` });
      }
    } catch (err) {
      await showFailureToast(err, { title: "Failed to reorder pins" });
    }
  }, []);

  const customTextRef = useRef(customText);
  customTextRef.current = customText;
  const refreshSeqRef = useRef(0);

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
    void refreshInput(source);
    return () => {
      refreshSeqRef.current += 1;
    };
  }, [source, refreshInput]);

  const effectiveInput = source === "custom" ? customText : inputText;

  const [query, setQuery] = useState("");
  const searching = query.trim().length > 0;
  const suggestionItems = useMemo(
    () =>
      isAllCommandsView && !searching && !savedOnly && !isLoading
        ? getInputSuggestionsWithReasons(effectiveInput, favoriteSet).flatMap((s) => {
            const cmd = commandsById.get(s.commandId);
            return cmd ? [{ command: cmd, reason: s.reason }] : [];
          })
        : [],
    [commandsById, isAllCommandsView, searching, savedOnly, isLoading, effectiveInput, favoriteSet],
  );
  const suggestionReasonById = useMemo(
    () => new Map(suggestionItems.map((item) => [item.command.id, item.reason])),
    [suggestionItems],
  );
  const inputSourceLabel = describeInputSource(source, resolvedSource);
  const inputStats = useMemo(() => getInputStats(effectiveInput), [effectiveInput]);
  const formattedInputStats = useMemo(() => {
    if (inputStats.chars === 0) {
      return "Empty";
    }
    const linePart = `${inputStats.lines.toLocaleString("en-US")} ${inputStats.lines === 1 ? "line" : "lines"}`;
    const charPart = `${inputStats.chars.toLocaleString("en-US")} ${inputStats.chars === 1 ? "char" : "chars"}`;
    const eolPart = inputStats.lineEnding !== "none" ? ` · ${inputStats.lineEnding}` : "";
    return `${linePart} · ${charPart}${eolPart}`;
  }, [inputStats]);

  const browserTitle = isAllCommandsView
    ? savedOnly
      ? "Saved Presets & Pipelines"
      : "Text Power Tools"
    : allCommands[0]
      ? CATEGORY_LABELS[allCommands[0].category]
      : "Text Power Tools";

  const navigationTitle =
    chainSteps.length > 0
      ? `Chain (${chainSteps.length}): ${formatChainTrail(chainSteps, commandsById)} · ${formattedInputStats}`
      : `${browserTitle} · ${inputSourceLabel} (${formattedInputStats})`;

  function clearChainState() {
    setChainSteps([]);
    setChainUndoStack([]);
    setChainOriginInput(null);
    lastExecutedStepRef.current = null;
  }

  function handleUseAsInput(text: string, step?: PipelineStep) {
    if (step) {
      const nextState = pushChainStepState(
        {
          steps: chainSteps,
          originInput: chainOriginInput,
          undoStack: chainUndoStack,
          currentText: effectiveInput,
        },
        text,
        step,
      );
      setChainSteps(nextState.steps);
      setChainOriginInput(nextState.originInput);
      setChainUndoStack(nextState.undoStack);
    }
    setCustomText(text);
    setInputText(text);
    setSource("custom");
  }

  function handleManualInputChange(text: string) {
    clearChainState();
    setCustomText(text);
    setInputText(text);
    setSource("custom");
  }

  async function handleUndoChainStep() {
    if (chainSteps.length === 0 || chainUndoStack.length === 0) {
      return;
    }
    const { nextState, undoneSteps, restoredText } = undoChainStepState({
      steps: chainSteps,
      originInput: chainOriginInput,
      undoStack: chainUndoStack,
      currentText: effectiveInput,
    });
    setChainSteps(nextState.steps);
    setChainUndoStack(nextState.undoStack);
    setChainOriginInput(nextState.originInput);
    if (restoredText !== undefined) {
      setCustomText(restoredText);
      setInputText(restoredText);
      setSource("custom");
    }
    const toastTitle =
      undoneSteps.length > 1
        ? `Undid ${undoneSteps.length} transferred steps`
        : `Undid: ${undoneSteps[0] ? (commandsById.get(undoneSteps[0].commandId)?.title ?? undoneSteps[0].commandId) : "step"}`;
    await showToast({ style: Toast.Style.Success, title: toastTitle });
  }

  async function handleResetChain() {
    const origin = chainOriginInput;
    clearChainState();
    if (origin !== null) {
      setCustomText(origin);
      setInputText(origin);
      setSource("custom");
    } else {
      await refreshInput(source);
    }
    await showToast({ style: Toast.Style.Success, title: "Chain reset" });
  }

  function openSaveChainForm() {
    if (chainSteps.length < 2) {
      return;
    }
    push(<SavePipelineForm chainSteps={chainSteps} stepTitleResolver={(id) => commandsById.get(id)?.title ?? id} />);
  }

  function openChainDiff() {
    if (chainOriginInput === null) {
      return;
    }
    const diff = formatUnifiedDiff(chainOriginInput, effectiveInput);
    const fence = getSafeFence(diff.diff);
    const approxSuffix = diff.approximate ? " (approximate)" : "";
    const trace = chainSteps
      .map(
        (step, idx) =>
          `${idx + 1}. ${commandsById.get(step.commandId)?.title ?? step.commandId}${step.enabled === false ? " (disabled)" : ""}`,
      )
      .join("\n");
    const markdown = [
      `### Chain Diff (${chainSteps.length} ${chainSteps.length === 1 ? "step" : "steps"})`,
      diff.changed
        ? `**Diff:** +${diff.added} / -${diff.removed} lines${approxSuffix}\n\n${fence}diff\n${diff.diff}\n${fence}`
        : "No changes — current text matches original input.",
      `**Steps:**\n${trace}`,
    ].join("\n\n");

    const synthetic: CommandDefinition = {
      id: "textPowerTools.chain",
      title: `Chain (${chainSteps.length} steps)`,
      category: "Format",
      kind: "transform",
      execute: () => ({ output: effectiveInput }),
    };

    push(
      <Detail
        navigationTitle="Chain Diff vs Original"
        markdown={markdown}
        actions={
          <ActionPanel>
            <Action
              title="Paste Current Output"
              icon={Icon.Document}
              onAction={() => void deliverResult(synthetic, { output: effectiveInput }, "paste", { useHUD: true })}
            />
            <Action
              title="Copy Current Output"
              icon={Icon.Clipboard}
              shortcut={Keyboard.Shortcut.Common.Copy}
              onAction={() => void deliverResult(synthetic, { output: effectiveInput }, "copy", { useHUD: true })}
            />
            {chainSteps.length >= 2 ? (
              <Action
                title="Save Chain as Pipeline"
                icon={Icon.SaveDocument}
                shortcut={Keyboard.Shortcut.Common.Save}
                onAction={openSaveChainForm}
              />
            ) : null}
            {chainUndoStack.length > 0 ? (
              <Action
                title={formatUndoChainActionTitle(chainSteps, chainUndoStack)}
                icon={Icon.Undo}
                shortcut={undoChainShortcut}
                onAction={() => {
                  void handleUndoChainStep();
                  pop();
                }}
              />
            ) : null}
          </ActionPanel>
        }
      />,
    );
  }

  async function handleInvokePinnedSlot(slotIndex: number) {
    const pinnedCmd = favoriteCommands[slotIndex];
    if (!pinnedCmd) {
      await showToast({ style: Toast.Style.Failure, title: `No command pinned in slot ${slotIndex + 1}` });
      return;
    }
    if (pinnedCmd.kind === "clearHistory") {
      const ok = await confirmAlert({
        title: `Run ${pinnedCmd.title}?`,
        message: "This pinned command modifies stored history.",
        primaryAction: { title: "Continue", style: Alert.ActionStyle.Destructive },
        dismissAction: { title: "Cancel", style: Alert.ActionStyle.Cancel },
      });
      if (!ok) {
        return;
      }
      await runWithParams(pinnedCmd, {}, "paste");
      return;
    }
    if (pinnedCmd.customView === "textSlots") {
      openTextSlotsView();
      return;
    }
    if (pinnedCmd.customView === "regexTester") {
      openRegexTesterView(pinnedCmd);
      return;
    }
    if (pinnedCmd.customView === "convertCase") {
      openConvertCaseView(pinnedCmd);
      return;
    }
    if (isOptionListCommand(pinnedCmd)) {
      openOptionList(pinnedCmd);
      return;
    }
    const resolved = resolveEffectiveParams(pinnedCmd, savedParamsMap[pinnedCmd.id]);
    if (resolved.missingRequired.length > 0 || needsSigningKey({ commandId: pinnedCmd.id, params: resolved.params })) {
      openParameterForm(pinnedCmd, resolved.params);
      return;
    }
    await runWithParams(pinnedCmd, resolved.params, "detail");
  }

  async function runSavedPreset(preset: ToolPreset, mode: "detail" | "paste" | "copy") {
    const cmd = commandsById.get(preset.commandId);
    if (!cmd) {
      await showFailureToast(`Command "${preset.commandId}" not found.`, { title: "Cannot run preset" });
      return;
    }
    await runWithParams(cmd, preset.params, mode);
  }

  async function runSavedPipelineFromHome(pipeline: PipelineDefinition, mode: "detail" | "paste" | "copy") {
    if (isLoading) return;
    try {
      const res = runPipeline(
        pipeline.steps,
        commandsById,
        effectiveInput,
        clipboardText,
        getTransformSettings(),
        false,
      );
      const isHalted = Boolean(res.requiresManualConfirmation || res.haltedAtStep);
      const synthetic: CommandDefinition = {
        id: pipeline.id,
        title: pipeline.name,
        category: "Format",
        kind: "transform",
        execute: () => ({ output: res.output }),
      };
      const execResult = {
        output: res.output,
        warning: res.warning,
        requiresManualConfirmation: res.requiresManualConfirmation,
        confirmationReason: res.confirmationReason,
        duplicateKeys: res.duplicateKeys,
        message:
          isHalted && res.haltedAtStep
            ? `Halted at step ${res.haltedAtStep.stepIndex + 1}: ${res.haltedAtStep.title}`
            : `${res.steps.length} ${res.steps.length === 1 ? "step" : "steps"}`,
      };
      if (isHalted || mode === "detail") {
        push(
          <ResultView
            command={synthetic}
            result={execResult}
            input={effectiveInput}
            inputSourceLabel={inputSourceLabel}
            statusLabel={
              isHalted && res.haltedAtStep
                ? `Halted at Step ${res.haltedAtStep.stepIndex + 1}`
                : isHalted
                  ? "Manual Review Required"
                  : "Full Result"
            }
            chainSteps={isHalted ? undefined : pipeline.steps}
          />,
        );
        return;
      }
      await deliverResult(synthetic, execResult, mode, { useHUD: true });
    } catch (err) {
      await showFailureToast(err, { title: `Pipeline "${pipeline.name}" failed` });
    }
  }

  function openRecentOutputs() {
    push(
      <RecentOutputsView
        onUseAsInput={(text) => {
          handleManualInputChange(text);
          pop();
        }}
      />,
    );
  }

  function afterCommandExecuted() {
    void refreshSavedParams();
    void refreshLastOperation();
    if (isAllCommandsView) {
      void refreshUsage();
    }
  }

  async function openCompareSecondInputPicker(
    cmd: CommandDefinition,
    params: Record<string, string>,
    mode: "detail" | "paste" | "copy" | "optionList",
  ) {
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
          subtitle="No active selection — type or paste the second text"
          icon={Icon.Pencil}
          actions={
            <ActionPanel>
              <Action
                title="Open Form"
                icon={Icon.Gear}
                onAction={() => {
                  pop();
                  openParameterForm(cmd, params);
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
                      if (mode === "optionList" && customViews?.renderOptionList) {
                        push(
                          customViews.renderOptionList({
                            command: cmd,
                            initialInput: effectiveInput,
                            clipboardText,
                            inputSource: source,
                            resolvedSource,
                            initialParams: { secondInput: slot.content },
                            chainSteps,
                            onExecuted: (p) => {
                              lastExecutedStepRef.current = savedStep({ commandId: cmd.id, params: p ?? {} });
                              afterCommandExecuted();
                            },
                            onUseAsInput: (text, p) => {
                              handleUseAsInput(text, { commandId: cmd.id, params: p ? { ...p } : {} });
                              pop();
                            },
                          }),
                        );
                      } else {
                        void runWithParams(
                          cmd,
                          { ...params, secondInput: slot.content },
                          mode === "optionList" ? "detail" : mode,
                        );
                      }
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

  async function handleRepeatLastOperation() {
    const op = lastOperation ?? (await getLastOperation());
    if (!op) {
      await showFailureToast("No previous operation recorded yet.", { title: "Nothing to Repeat" });
      return;
    }
    let cmd = commandsById.get(op.commandId);
    if (!cmd) {
      const { ALL_COMMANDS } = await import("../lib/commands");
      cmd = ALL_COMMANDS.find((c) => c.id === op.commandId);
    }
    if (!cmd) {
      await showFailureToast(`Command "${op.commandId}" is no longer available.`, {
        title: "Cannot Repeat Last Operation",
      });
      return;
    }
    const { input: freshInput, clipboard: freshClipboard, resolvedSource: freshSource } = await readInputAndClipboard();
    setInputText(freshInput);
    setClipboardText(freshClipboard);
    setResolvedSource(freshSource);
    const safeParams = savedStep({ commandId: cmd.id, params: op.params }).params;
    if (needsSigningKey({ commandId: cmd.id, params: safeParams })) {
      openParameterForm(cmd, safeParams, freshInput, freshClipboard);
      return;
    }
    if (requiresCompareSecondInput(cmd.id, safeParams, freshSource, freshSource)) {
      await openCompareSecondInputPicker(cmd, safeParams, "detail");
      return;
    }
    try {
      if (cmd.kind === "transform" && !freshInput) {
        openCustomInputEditor();
        return;
      }
      // Repeating is an independent operation: do not inherit the browser's current chain.
      const res = await executeCommandDefinition(cmd, safeParams, freshInput, freshClipboard);
      lastExecutedStepRef.current = savedStep({ commandId: cmd.id, params: safeParams });
      afterCommandExecuted();
      if (res.sideEffectOnly) {
        await deliverResult(cmd, res, "copy", { useHUD: false });
        return;
      }
      if (res.requiresManualConfirmation) {
        push(
          <ResultView
            command={cmd}
            result={res}
            input={cmd.kind === "generate" ? undefined : freshInput}
            inputSourceLabel={cmd.kind === "generate" ? undefined : describeResolvedInputSource(freshSource)}
            statusLabel="Manual Review Required"
            onUseAsInput={(text) => {
              handleUseAsInput(text, savedStep({ commandId: cmd.id, params: safeParams }));
              pop();
            }}
          />,
        );
        return;
      }
      await deliverResult(cmd, res, "paste", { useHUD: true });
    } catch (err) {
      await showFailureToast(err, { title: `Failed to repeat ${cmd.title}` });
    }
  }

  async function runWithParams(
    cmd: CommandDefinition,
    params: Record<string, string>,
    mode: "detail" | "paste" | "copy",
    preview?: CommandPreviewResult,
  ) {
    try {
      if (isLoading) return;
      if (cmd.kind === "transform" && !effectiveInput) return openCustomInputEditor();
      if (requiresCompareSecondInput(cmd.id, params, source, resolvedSource)) {
        await openCompareSecondInputPicker(cmd, params, mode);
        return;
      }
      const settings = getTransformSettings();
      const expectedCacheKey = buildPreviewCacheKey({
        command: cmd,
        input: effectiveInput,
        clipboard: clipboardText,
        savedParams: params,
        settings,
        secondInputRequired: false,
      });
      const validPreviewResult = preview && preview.cacheKey === expectedCacheKey ? preview.result : undefined;
      const res = await executeCommandDefinition(cmd, params, effectiveInput, clipboardText, {
        chainSteps,
        preview: validPreviewResult,
      });
      const step = savedStep({ commandId: cmd.id, params });
      lastExecutedStepRef.current = step;
      afterCommandExecuted();
      if (res.sideEffectOnly) {
        await deliverResult(cmd, res, "copy", { useHUD: false });
        return;
      }
      if (res.requiresManualConfirmation) {
        push(
          <ResultView
            command={cmd}
            result={res}
            input={cmd.kind === "generate" ? undefined : effectiveInput}
            inputSourceLabel={cmd.kind === "generate" ? undefined : inputSourceLabel}
            statusLabel="Manual Review Required"
            chainSteps={[...chainSteps, step]}
            onUseAsInput={(text) => {
              handleUseAsInput(text, step);
              pop();
            }}
          />,
        );
        return;
      }
      if (mode === "paste" || mode === "copy") {
        await deliverResult(cmd, res, mode, { useHUD: true });
      } else {
        push(
          <ResultView
            command={cmd}
            result={res}
            input={cmd.kind === "generate" ? undefined : effectiveInput}
            inputSourceLabel={cmd.kind === "generate" ? undefined : inputSourceLabel}
            chainSteps={[...chainSteps, step]}
            onUseAsInput={(text) => {
              handleUseAsInput(text, step);
              pop();
            }}
          />,
        );
      }
    } catch (err) {
      await showFailureToast(err, { title: "Command failed" });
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
                handleManualInputChange(values.text ?? "");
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
          defaultValue={effectiveInput}
        />
      </Form>,
    );
  }

  function openParameterForm(
    cmd: CommandDefinition,
    initialParamsOverride?: Record<string, string>,
    inputOverride?: string,
    clipboardOverride?: string,
  ) {
    const targetInput = inputOverride ?? effectiveInput;
    const targetClipboard = clipboardOverride ?? clipboardText;
    push(
      <ParameterForm
        command={cmd}
        navigationTitle={cmd.title}
        initialInput={targetInput}
        inputSourceLabel={inputSourceLabel}
        initialParams={initialParamsOverride}
        chainSteps={chainSteps}
        onExecute={async (params, override) => {
          if (requiresCompareSecondInput(cmd.id, params, source, resolvedSource)) {
            throw new Error("Enter a second input or choose a text slot; clipboard is also the first input.");
          }
          lastExecutedStepRef.current = savedStep({ commandId: cmd.id, params });
          const res = await executeCommandDefinition(cmd, params, override ?? targetInput, targetClipboard, {
            chainSteps,
          });
          afterCommandExecuted();
          return res;
        }}
        onUseAsInput={(text) => {
          const step =
            lastExecutedStepRef.current?.commandId === cmd.id
              ? lastExecutedStepRef.current
              : { commandId: cmd.id, params: {} };
          handleUseAsInput(text, step);
          pop();
          pop();
        }}
      />,
    );
  }

  function openOptionList(cmd: CommandDefinition) {
    if (!isOptionListCommand(cmd) || !customViews?.renderOptionList) {
      openParameterForm(cmd);
      return;
    }
    if (requiresCompareSecondInput(cmd.id, {}, source, resolvedSource)) {
      void openCompareSecondInputPicker(cmd, {}, "optionList");
      return;
    }
    push(
      customViews.renderOptionList({
        command: cmd,
        initialInput: effectiveInput,
        clipboardText,
        inputSource: source,
        resolvedSource,
        chainSteps,
        onExecuted: (params) => {
          lastExecutedStepRef.current = savedStep({ commandId: cmd.id, params: params ?? {} });
          afterCommandExecuted();
        },
        onUseAsInput: (text, params) => {
          const step: PipelineStep = {
            commandId: cmd.id,
            params: params
              ? { ...params }
              : lastExecutedStepRef.current?.commandId === cmd.id
                ? { ...lastExecutedStepRef.current.params }
                : {},
          };
          handleUseAsInput(text, step);
          pop();
        },
      }),
    );
  }

  function openConvertCaseView(cmd: CommandDefinition) {
    if (!customViews?.renderConvertCase) {
      openParameterForm(cmd);
      return;
    }
    push(
      customViews.renderConvertCase({
        command: cmd,
        initialInput: effectiveInput,
        chainSteps,
        onExecuted: (params) => {
          lastExecutedStepRef.current = savedStep({ commandId: cmd.id, params: params ?? {} });
          afterCommandExecuted();
        },
        onUseAsInput: (text) => {
          const step =
            lastExecutedStepRef.current?.commandId === cmd.id
              ? { ...lastExecutedStepRef.current, params: { ...lastExecutedStepRef.current.params } }
              : { commandId: cmd.id, params: {} };
          handleUseAsInput(text, step);
          pop();
        },
      }),
    );
  }

  function openTextSlotsView() {
    if (!customViews?.renderTextSlots) {
      return;
    }
    push(customViews.renderTextSlots({ initialInput: effectiveInput }));
  }

  function openRegexTesterView(cmd: CommandDefinition) {
    if (!customViews?.renderRegexTester) {
      openParameterForm(cmd);
      return;
    }
    push(
      customViews.renderRegexTester({
        chainSteps,
        command: cmd,
        initialInput: effectiveInput,
        onExecuted: () => {
          afterCommandExecuted();
        },
        onUseAsInput: (text, params) => {
          handleUseAsInput(text, { commandId: cmd.id, params });
          pop();
        },
      }),
    );
  }

  function getPreviewForCommand(cmd: CommandDefinition) {
    return buildCommandPreview({
      command: cmd,
      input: effectiveInput,
      clipboard: clipboardText,
      inputSourceLabel,
      savedParams: savedParamsMap[cmd.id],
      secondInputRequired: requiresCompareSecondInput(cmd.id, savedParamsMap[cmd.id] ?? {}, source, resolvedSource),
      settings: getTransformSettings(),
    });
  }

  const unifiedSearch = useMemo(
    () =>
      buildUnifiedSearchSections({
        query,
        commandSections: normalizedSections,
        presets: savedPresets,
        pipelines: savedPipelines,
        commandsById,
        savedOnly,
      }),
    [query, normalizedSections, savedPresets, savedPipelines, commandsById, savedOnly],
  );

  const sections = [
    ...(!searching && !savedOnly
      ? [
          {
            key: "fav",
            itemPrefix: "fav:",
            title: "Pinned Favorites",
            subtitle: String(favoriteCommands.length),
            inset: undefined,
            items: favoriteCommands,
          },
          {
            key: "suggest",
            itemPrefix: "suggest:",
            title: "Suggested for Input",
            subtitle: String(suggestionItems.length),
            inset: undefined,
            items: suggestionItems.map((s) => s.command),
          },
          {
            key: "recent",
            itemPrefix: "recent:",
            title: "Recently Used",
            subtitle: String(recentCommands.length),
            inset: undefined,
            items: recentCommands,
          },
        ]
      : []),
    ...unifiedSearch.commandSections.map((section) => ({
      key: section.key,
      itemPrefix: section.itemPrefix,
      title: section.title,
      subtitle: section.subtitle,
      inset: section.inset,
      items: section.commands,
    })),
  ].filter((section) => section.items.length);

  const showSavedInHome = (searching || savedOnly) && isAllCommandsView;
  const matchedPresets = showSavedInHome ? unifiedSearch.presets : [];
  const matchedPipelines = showSavedInHome ? unifiedSearch.pipelines : [];

  const selectedItemId = resolveSelectedItemId(sections, selectedItemKey);
  const selectedCommandId = findCommandIdForItemId(sections, selectedItemId);
  const selectedCommand = selectedCommandId ? commandsById.get(selectedCommandId) : undefined;
  const currentPreview = useMemo(() => {
    if (!selectedCommand || !showListPreview || isLoading) return;
    return buildCommandPreview({
      command: selectedCommand,
      input: effectiveInput,
      clipboard: clipboardText,
      inputSourceLabel,
      savedParams: savedParamsMap[selectedCommand.id],
      secondInputRequired: requiresCompareSecondInput(
        selectedCommand.id,
        savedParamsMap[selectedCommand.id] ?? {},
        source,
        resolvedSource,
      ),
      settings: getTransformSettings(),
    });
  }, [
    selectedCommand,
    showListPreview,
    isLoading,
    effectiveInput,
    clipboardText,
    inputSourceLabel,
    savedParamsMap,
    source,
    resolvedSource,
  ]);

  function renderCommandActions(
    cmd: CommandDefinition,
    isListMode: boolean,
    preview?: ReturnType<typeof buildCommandPreview>,
    insidePreview = false,
  ) {
    const hasParams = (cmd.parameters?.length ?? 0) > 0;
    const useOptionList = isOptionListCommand(cmd);
    const useConvertCaseView = cmd.customView === "convertCase";
    const useTextSlotsView = cmd.customView === "textSlots";
    const useRegexTesterView = cmd.customView === "regexTester";
    const isFavorite = favoriteSet.has(cmd.id);
    const optionListActionTitle = cmd.id === "textPowerTools.changeCase" ? "Select Target Case" : "Choose Option";
    const canOfferQuickRun =
      hasParams && (cmd.kind === "transform" || cmd.kind === "generate") && !useTextSlotsView && !useRegexTesterView;
    const quickResolved = canOfferQuickRun ? resolveEffectiveParams(cmd, savedParamsMap[cmd.id]) : null;
    const quickAvailability = quickResolved
      ? getShortcutAvailability({
          requiresSigningKey: needsSigningKey({ commandId: cmd.id, params: quickResolved.params }),
          missingRequired: quickResolved.missingRequired.length > 0,
          hasInput: cmd.kind === "generate" || effectiveInput !== "",
          isTransform: cmd.kind === "transform",
          copyOnly: preview?.result?.copyOnly,
          copyTarget: quickResolved.params.target === "copy",
        })
      : null;
    const hasQuickRun =
      !isLoading &&
      quickResolved !== null &&
      quickAvailability !== null &&
      !requiresCompareSecondInput(cmd.id, quickResolved.params, source, resolvedSource) &&
      (quickAvailability.canCopy || quickAvailability.canPreview);

    return (
      <ActionPanel>
        {useTextSlotsView ? (
          <Action title="Open Text Slots Manager" icon={Icon.Tray} onAction={openTextSlotsView} />
        ) : useRegexTesterView ? (
          <Action title="Open Regex Tester" icon={Icon.MagnifyingGlass} onAction={() => openRegexTesterView(cmd)} />
        ) : useConvertCaseView ? (
          <>
            <Action title="Open Case Converter" icon={Icon.List} onAction={() => openConvertCaseView(cmd)} />
            <Action
              title="Configure in Form"
              shortcut={configureShortcut}
              icon={Icon.Gear}
              onAction={() => openParameterForm(cmd)}
            />
          </>
        ) : useOptionList ? (
          <>
            <Action title={optionListActionTitle} icon={Icon.List} onAction={() => openOptionList(cmd)} />
            <Action
              title="Configure in Form"
              shortcut={configureShortcut}
              icon={Icon.Gear}
              onAction={() => openParameterForm(cmd)}
            />
          </>
        ) : cmd.kind === "clearHistory" ? (
          <>
            <Action
              title="Clear Filter and Extract History"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              onAction={() => void runWithParams(cmd, {}, "paste")}
            />
            <Action
              title="Configure Scope / Age"
              shortcut={configureShortcut}
              icon={Icon.Gear}
              onAction={() => openParameterForm(cmd)}
            />
          </>
        ) : hasParams ? (
          <Action
            title="Configure & Run"
            shortcut={configureShortcut}
            icon={Icon.Play}
            onAction={() => openParameterForm(cmd)}
          />
        ) : !effectiveInput && cmd.kind === "transform" ? (
          <Action title="Enter Input" icon={Icon.Pencil} onAction={openCustomInputEditor} />
        ) : (
          <>
            <Action
              title="Paste Result"
              shortcut={pasteShortcut}
              icon={Icon.Document}
              onAction={() => void runWithParams(cmd, {}, "paste", preview)}
            />
            <Action
              title="View Full Result"
              shortcut={viewShortcut}
              icon={Icon.Eye}
              onAction={() => void runWithParams(cmd, {}, "detail", preview)}
            />
            <Action
              title="Copy Result to Clipboard"
              icon={Icon.Clipboard}
              shortcut={Keyboard.Shortcut.Common.Copy}
              onAction={() => void runWithParams(cmd, {}, "copy", preview)}
            />
          </>
        )}
        {hasQuickRun && quickResolved ? (
          <>
            <Action
              title="View Full Result"
              shortcut={viewShortcut}
              icon={Icon.Eye}
              onAction={() => void runWithParams(cmd, quickResolved.params, "detail", preview)}
            />
            {quickAvailability?.canPaste ? (
              <Action
                title="Quick Paste (Last/Default Params)"
                icon={Icon.Bolt}
                shortcut={pasteShortcut}
                onAction={() => void runWithParams(cmd, quickResolved.params, "paste", preview)}
              />
            ) : null}
            <Action
              title="Quick Copy (Last/Default Params)"
              icon={Icon.Clipboard}
              shortcut={Keyboard.Shortcut.Common.Copy}
              onAction={() => void runWithParams(cmd, quickResolved.params, "copy", preview)}
            />
          </>
        ) : null}
        {chainSteps.length > 0 ? (
          <ActionPanel.Section title="Chain">
            {chainUndoStack.length > 0 ? (
              <Action
                title={formatUndoChainActionTitle(chainSteps, chainUndoStack)}
                icon={Icon.Undo}
                shortcut={undoChainShortcut}
                onAction={() => void handleUndoChainStep()}
              />
            ) : null}
            {chainOriginInput !== null ? (
              <Action
                title="Compare with Original Input"
                icon={Icon.Switch}
                shortcut={toggleDiffShortcut}
                onAction={openChainDiff}
              />
            ) : null}
            {chainSteps.length >= 2 ? (
              <Action
                title="Save Chain as Pipeline"
                icon={Icon.SaveDocument}
                shortcut={Keyboard.Shortcut.Common.Save}
                onAction={openSaveChainForm}
              />
            ) : null}
            <Action
              title="Reset Chain"
              icon={Icon.XMarkCircle}
              style={Action.Style.Destructive}
              onAction={() => void handleResetChain()}
            />
          </ActionPanel.Section>
        ) : null}
        <ActionPanel.Section title="Tools & History">
          {lastOperation ? (
            <Action
              title="Repeat Last Operation"
              icon={Icon.Repeat}
              shortcut={repeatLastShortcut}
              onAction={() => void handleRepeatLastOperation()}
            />
          ) : null}
          {SENSITIVE_HISTORY_SKIP_IDS.has(cmd.id) ? (
            <Action
              title="Always Excluded from History"
              icon={Icon.Lock}
              onAction={() => showToast({ style: Toast.Style.Success, title: "This command is always private" })}
            />
          ) : (
            <Action
              title={privateIds.includes(cmd.id) ? "Allow in Output History" : "Exclude from Output History"}
              icon={privateIds.includes(cmd.id) ? Icon.LockUnlocked : Icon.Lock}
              onAction={async () => {
                try {
                  const ids = await togglePrivateId(cmd.id);
                  setPrivateIds(ids);
                  await showToast({
                    style: Toast.Style.Success,
                    title: ids.includes(cmd.id) ? "Excluded from output history" : "Allowed in output history",
                  });
                } catch (error) {
                  await showFailureToast(error, { title: "Cannot change privacy settings" });
                }
              }}
            />
          )}
          <Action
            title={isFavorite ? "Unpin from Favorites" : "Pin to Favorites"}
            icon={isFavorite ? Icon.StarDisabled : Icon.Star}
            shortcut={favoriteShortcut}
            onAction={() => void handleToggleFavorite(cmd.id)}
          />
          <Action
            title={savedOnly ? "Show All Commands" : "Filter to Saved Presets & Pipelines"}
            icon={Icon.Bookmark}
            shortcut={toggleSavedFilterShortcut}
            onAction={() => setSavedOnly((prev) => !prev)}
          />
          <Action
            title={browserLayout === "grid" ? "Switch to List View" : "Switch to Grid View"}
            icon={browserLayout === "grid" ? Icon.List : Icon.AppWindowGrid3x3}
            shortcut={toggleLayoutShortcut}
            onAction={handleToggleLayout}
          />
          {isFavorite ? (
            <>
              {favorites.indexOf(cmd.id) > 0 ? (
                <Action
                  title="Move Pin up"
                  icon={Icon.ArrowUp}
                  onAction={() => void handleMoveFavorite(cmd.id, "up")}
                />
              ) : null}
              {favorites.indexOf(cmd.id) < favorites.length - 1 ? (
                <Action
                  title="Move Pin Down"
                  icon={Icon.ArrowDown}
                  onAction={() => void handleMoveFavorite(cmd.id, "down")}
                />
              ) : null}
            </>
          ) : null}
          {favoriteCommands.length > 0 ? (
            <ActionPanel.Submenu title="Quick Run Pinned (1–5)" icon={Icon.Star}>
              {favoriteCommands.slice(0, 5).map((favCmd, idx) => (
                <Action
                  key={`quick-pin-${favCmd.id}`}
                  title={`${getPinSlotBadge(idx)}: ${favCmd.title}`}
                  shortcut={pinShortcuts[idx]}
                  icon={
                    COMMAND_ICONS[favCmd.id] ? { source: COMMAND_ICONS[favCmd.id] } : getCategoryIcon(favCmd.category)
                  }
                  onAction={() => void handleInvokePinnedSlot(idx)}
                />
              ))}
            </ActionPanel.Submenu>
          ) : null}
          <Action
            title="Shortcut Help"
            icon={Icon.QuestionMarkCircle}
            shortcut={shortcutHelpShortcut}
            onAction={() =>
              push(
                <ShortcutHelpView
                  screenTitle={browserTitle}
                  shiftRMeaning="Not bound on Home (use Cmd+R / Ctrl+R to refresh input)."
                  entries={[
                    { shortcut: "Cmd/Ctrl+Enter", action: "View full result" },
                    {
                      shortcut: "Cmd/Ctrl+Shift+Enter",
                      action: "Paste result",
                      note:
                        hasQuickRun && !quickAvailability?.canPaste ? "Unavailable (copy-only/no input)" : undefined,
                    },
                    {
                      shortcut: "Cmd/Ctrl+Shift+L",
                      action: "Repeat last operation",
                      note: lastOperation ? "Active" : "No previous run",
                    },
                    { shortcut: "Cmd/Ctrl+Shift+F", action: "Pin / unpin favorite" },
                    { shortcut: "Cmd/Ctrl+Opt+1..5", action: "Invoke pinned slot 1–5" },
                    { shortcut: "Cmd/Ctrl+Shift+B", action: "Toggle saved presets & pipelines filter" },
                    { shortcut: "Cmd/Ctrl+Shift+V", action: "Toggle Grid / List view" },
                    { shortcut: "Cmd/Ctrl+Shift+P", action: "Toggle preview pane" },
                    { shortcut: "Cmd/Ctrl+Shift+H", action: "View recent outputs" },
                    {
                      shortcut: "Cmd/Ctrl+Shift+Z",
                      action: "Undo chain step",
                      note: chainUndoStack.length > 0 ? "Active" : "No active chain",
                    },
                  ]}
                  disabledReasons={[
                    ...(!effectiveInput && cmd.kind === "transform"
                      ? ["No input available for transform command."]
                      : []),
                    ...(preview?.requiresManualConfirmation ? ["Manual confirmation required before delivery."] : []),
                    ...(preview?.coverageLabel
                      ? [`Partial preview: ${preview.coverageLabel}. Use View Full Result.`]
                      : []),
                  ]}
                />,
              )
            }
          />
          {!insidePreview ? (
            <Action
              title={isListMode ? (showListPreview ? "Hide Preview" : "Show Preview") : "Preview Command"}
              icon={Icon.Sidebar}
              shortcut={togglePreviewShortcut}
              onAction={() => (isListMode ? setShowListPreview((prev) => !prev) : openPreview(cmd))}
            />
          ) : null}
          <Action
            title="View Recent Outputs"
            icon={Icon.Clock}
            shortcut={recentOutputsShortcut}
            onAction={openRecentOutputs}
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
              clearChainState();
              if (source === "custom") {
                setSource("selection");
              } else {
                void refreshInput(source);
              }
            }}
          />
          {recentCommands.length > 0 ? (
            <Action
              title="Clear Recently Used"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              onAction={async () => {
                await clearCommandUsage();
                setUsage({});
              }}
            />
          ) : null}
          <Action.CopyToClipboard
            title="Copy Command ID"
            content={cmd.id}
            shortcut={Keyboard.Shortcut.Common.CopyName}
          />
        </ActionPanel.Section>
      </ActionPanel>
    );
  }

  function openPreview(cmd: CommandDefinition) {
    const preview = getPreviewForCommand(cmd);
    push(
      <Detail
        navigationTitle={cmd.title}
        markdown={preview.markdown}
        actions={renderCommandActions(cmd, false, preview, true)}
      />,
    );
  }

  function getItemMeta(cmd: CommandDefinition, keyPrefix: string) {
    const hasParams = (cmd.parameters?.length ?? 0) > 0;
    const useOptionList = isOptionListCommand(cmd);
    const useConvertCaseView = cmd.customView === "convertCase";
    const useTextSlotsView = cmd.customView === "textSlots";
    const useRegexTesterView = cmd.customView === "regexTester";
    const isFavorite = favoriteSet.has(cmd.id);
    const pinIndex = isFavorite ? favorites.indexOf(cmd.id) : -1;
    const isRecent = usage[cmd.id] !== undefined;
    const optionCount = getPrimarySelectOptionCount(cmd);
    const suggestReason = keyPrefix === "suggest:" ? suggestionReasonById.get(cmd.id) : undefined;
    const staticSample = getStaticCommandSample(cmd.id);
    const baseSubtitle = useTextSlotsView
      ? "Slots 1–5"
      : useRegexTesterView
        ? "Live tester"
        : useConvertCaseView
          ? `${optionCount} cases`
          : useOptionList
            ? cmd.id === "textPowerTools.changeCase"
              ? `${optionCount} cases`
              : `${optionCount} options`
            : hasParams
              ? cmd.kind === "generate"
                ? "Insert · Params"
                : "Params"
              : cmd.kind === "generate"
                ? "Insert"
                : "Instant";
    const statusText = formatStatusBadgeText({
      isPrivate: SENSITIVE_HISTORY_SKIP_IDS.has(cmd.id) || privateIds.includes(cmd.id),
      isFavorite: isFavorite && !keyPrefix.startsWith("fav:"),
      pinIndex: keyPrefix.startsWith("fav:") ? pinIndex : undefined,
      isRecent: isRecent && !keyPrefix.startsWith("recent:"),
    });
    const pinPrefix = keyPrefix.startsWith("fav:") && pinIndex >= 0 ? getPinSlotBadge(pinIndex) : "";
    const subtitle = [pinPrefix, suggestReason, statusText, baseSubtitle].filter(Boolean).join(" · ");
    return {
      hasParams,
      useOptionList,
      useConvertCaseView,
      useTextSlotsView,
      useRegexTesterView,
      subtitle,
      suggestReason,
      staticSample,
    };
  }

  function renderGridItem(cmd: CommandDefinition, keyPrefix = "") {
    const {
      hasParams,
      useOptionList,
      useConvertCaseView,
      useTextSlotsView,
      useRegexTesterView,
      subtitle,
      staticSample,
    } = getItemMeta(cmd, keyPrefix);
    const accessory: Grid.Item.Accessory = useTextSlotsView
      ? { icon: Icon.Tray, tooltip: "Opens text slots manager" }
      : useRegexTesterView
        ? { icon: Icon.MagnifyingGlass, tooltip: "Opens live regex tester" }
        : useConvertCaseView || useOptionList
          ? {
              icon: Icon.List,
              tooltip: useConvertCaseView ? "Opens case converter" : "Opens option list with live preview",
            }
          : hasParams
            ? { icon: Icon.Gear, tooltip: "Configurable parameters" }
            : cmd.kind === "generate"
              ? { icon: Icon.PlusCircle, tooltip: "Generates text" }
              : { icon: Icon.Bolt, tooltip: "Runs immediately" };

    return (
      <Grid.Item
        key={`${keyPrefix}${cmd.id}`}
        id={`${keyPrefix}${cmd.id}`}
        content={COMMAND_ICONS[cmd.id] ? { source: COMMAND_ICONS[cmd.id] } : getCategoryIcon(cmd.category)}
        title={cmd.title}
        subtitle={staticSample && !keyPrefix.startsWith("suggest:") ? staticSample : subtitle}
        accessory={accessory}
        keywords={[...(cmd.keywords ?? []), cmd.title, cmd.id, CATEGORY_LABELS[cmd.category]]}
        actions={renderCommandActions(cmd, false)}
      />
    );
  }

  function renderListItem(cmd: CommandDefinition, keyPrefix = "") {
    const { subtitle, suggestReason } = getItemMeta(cmd, keyPrefix);
    const itemId = `${keyPrefix}${cmd.id}`;
    const preview = selectedItemId === itemId ? currentPreview : undefined;
    const accessories = !showListPreview && suggestReason ? [{ text: suggestReason, icon: Icon.LightBulb }] : undefined;
    return (
      <List.Item
        key={itemId}
        id={itemId}
        icon={COMMAND_ICONS[cmd.id] ? { source: COMMAND_ICONS[cmd.id] } : getCategoryIcon(cmd.category)}
        title={cmd.title}
        subtitle={showListPreview ? undefined : subtitle}
        accessories={accessories}
        keywords={[...(cmd.keywords ?? []), cmd.title, cmd.id, CATEGORY_LABELS[cmd.category]]}
        detail={preview ? <List.Item.Detail markdown={preview.markdown} /> : undefined}
        actions={renderCommandActions(cmd, true, preview)}
      />
    );
  }

  const onInputSourceChange = (val: string) => {
    clearChainState();
    setSource(val as InputSource);
  };

  if (browserLayout === "list") {
    return (
      <List
        navigationTitle={navigationTitle}
        isLoading={isLoading}
        isShowingDetail={showListPreview}
        selectedItemId={selectedItemId}
        onSelectionChange={(id) => setSelectedItemKey(id ?? null)}
        filtering={true}
        onSearchTextChange={setQuery}
        searchBarPlaceholder={`Search ${allCommands.length} commands...`}
        searchBarAccessory={
          <List.Dropdown tooltip="Input Source" value={source} onChange={onInputSourceChange}>
            <List.Dropdown.Item
              title="Selected Text (fallback: Clipboard)"
              value="selection"
              icon={Icon.TextSelection}
            />
            <List.Dropdown.Item title="Clipboard" value="clipboard" icon={Icon.Clipboard} />
            <List.Dropdown.Item title="Custom Input" value="custom" icon={Icon.Pencil} />
          </List.Dropdown>
        }
      >
        {matchedPresets.length > 0 ? (
          <List.Section title="Saved Presets" subtitle={String(matchedPresets.length)}>
            {matchedPresets.map((preset) => {
              const baseCmd = commandsById.get(preset.commandId);
              return (
                <List.Item
                  key={`preset:${preset.id}`}
                  id={`preset:${preset.id}`}
                  icon={Icon.Bookmark}
                  title={preset.name}
                  subtitle={baseCmd ? baseCmd.title : preset.commandId}
                  keywords={[preset.name, preset.commandId, baseCmd?.title ?? ""]}
                  actions={
                    <ActionPanel>
                      <Action
                        title="Run Preset (View Result)"
                        icon={Icon.Eye}
                        onAction={() => void runSavedPreset(preset, "detail")}
                      />
                      <Action
                        title="Paste Preset Result"
                        icon={Icon.Document}
                        shortcut={pasteShortcut}
                        onAction={() => void runSavedPreset(preset, "paste")}
                      />
                      <Action
                        title="Copy Preset Result"
                        icon={Icon.Clipboard}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                        onAction={() => void runSavedPreset(preset, "copy")}
                      />
                      <Action
                        title={savedOnly ? "Show All Commands" : "Filter to Saved Presets & Pipelines"}
                        icon={Icon.Bookmark}
                        shortcut={toggleSavedFilterShortcut}
                        onAction={() => setSavedOnly((prev) => !prev)}
                      />
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        ) : null}
        {matchedPipelines.length > 0 ? (
          <List.Section title="Saved Pipelines" subtitle={String(matchedPipelines.length)}>
            {matchedPipelines.map((pipeline) => (
              <List.Item
                key={`pipeline:${pipeline.id}`}
                id={`pipeline:${pipeline.id}`}
                icon={Icon.Layers}
                title={pipeline.name}
                subtitle={pipeline.description || `${pipeline.steps.length} steps`}
                keywords={[pipeline.name, pipeline.description ?? "", ...pipeline.steps.map((s) => s.commandId)]}
                actions={
                  <ActionPanel>
                    <Action
                      title="Run Pipeline (View Result)"
                      icon={Icon.Eye}
                      onAction={() => void runSavedPipelineFromHome(pipeline, "detail")}
                    />
                    <Action
                      title="Paste Pipeline Result"
                      icon={Icon.Document}
                      shortcut={pasteShortcut}
                      onAction={() => void runSavedPipelineFromHome(pipeline, "paste")}
                    />
                    <Action
                      title="Copy Pipeline Result"
                      icon={Icon.Clipboard}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                      onAction={() => void runSavedPipelineFromHome(pipeline, "copy")}
                    />
                    <Action
                      title={savedOnly ? "Show All Commands" : "Filter to Saved Presets & Pipelines"}
                      icon={Icon.Bookmark}
                      shortcut={toggleSavedFilterShortcut}
                      onAction={() => setSavedOnly((prev) => !prev)}
                    />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        ) : null}
        {sections.map((section) => (
          <List.Section key={section.key} title={section.title} subtitle={section.subtitle}>
            {section.items.map((cmd) => renderListItem(cmd, section.itemPrefix))}
          </List.Section>
        ))}
      </List>
    );
  }

  return (
    <Grid
      navigationTitle={navigationTitle}
      columns={gridColumns}
      aspectRatio="1"
      fit={Grid.Fit.Contain}
      inset={Grid.Inset.Small}
      isLoading={isLoading}
      selectedItemId={selectedItemId}
      onSelectionChange={(id) => setSelectedItemKey(id ?? null)}
      filtering={true}
      onSearchTextChange={setQuery}
      searchBarPlaceholder={`Search ${allCommands.length} commands...`}
      searchBarAccessory={
        <Grid.Dropdown tooltip="Input Source" value={source} onChange={onInputSourceChange}>
          <Grid.Dropdown.Item title="Selected Text (fallback: Clipboard)" value="selection" icon={Icon.TextSelection} />
          <Grid.Dropdown.Item title="Clipboard" value="clipboard" icon={Icon.Clipboard} />
          <Grid.Dropdown.Item title="Custom Input" value="custom" icon={Icon.Pencil} />
        </Grid.Dropdown>
      }
    >
      {matchedPresets.length > 0 ? (
        <Grid.Section title="Saved Presets" subtitle={String(matchedPresets.length)}>
          {matchedPresets.map((preset) => {
            const baseCmd = commandsById.get(preset.commandId);
            return (
              <Grid.Item
                key={`preset:${preset.id}`}
                id={`preset:${preset.id}`}
                content={Icon.Bookmark}
                title={preset.name}
                subtitle={baseCmd ? baseCmd.title : preset.commandId}
                keywords={[preset.name, preset.commandId, baseCmd?.title ?? ""]}
                actions={
                  <ActionPanel>
                    <Action
                      title="Run Preset (View Result)"
                      icon={Icon.Eye}
                      onAction={() => void runSavedPreset(preset, "detail")}
                    />
                    <Action
                      title="Paste Preset Result"
                      icon={Icon.Document}
                      shortcut={pasteShortcut}
                      onAction={() => void runSavedPreset(preset, "paste")}
                    />
                    <Action
                      title="Copy Preset Result"
                      icon={Icon.Clipboard}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                      onAction={() => void runSavedPreset(preset, "copy")}
                    />
                    <Action
                      title={savedOnly ? "Show All Commands" : "Filter to Saved Presets & Pipelines"}
                      icon={Icon.Bookmark}
                      shortcut={toggleSavedFilterShortcut}
                      onAction={() => setSavedOnly((prev) => !prev)}
                    />
                  </ActionPanel>
                }
              />
            );
          })}
        </Grid.Section>
      ) : null}
      {matchedPipelines.length > 0 ? (
        <Grid.Section title="Saved Pipelines" subtitle={String(matchedPipelines.length)}>
          {matchedPipelines.map((pipeline) => (
            <Grid.Item
              key={`pipeline:${pipeline.id}`}
              id={`pipeline:${pipeline.id}`}
              content={Icon.Layers}
              title={pipeline.name}
              subtitle={pipeline.description || `${pipeline.steps.length} steps`}
              keywords={[pipeline.name, pipeline.description ?? "", ...pipeline.steps.map((s) => s.commandId)]}
              actions={
                <ActionPanel>
                  <Action
                    title="Run Pipeline (View Result)"
                    icon={Icon.Eye}
                    onAction={() => void runSavedPipelineFromHome(pipeline, "detail")}
                  />
                  <Action
                    title="Paste Pipeline Result"
                    icon={Icon.Document}
                    shortcut={pasteShortcut}
                    onAction={() => void runSavedPipelineFromHome(pipeline, "paste")}
                  />
                  <Action
                    title="Copy Pipeline Result"
                    icon={Icon.Clipboard}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                    onAction={() => void runSavedPipelineFromHome(pipeline, "copy")}
                  />
                  <Action
                    title={savedOnly ? "Show All Commands" : "Filter to Saved Presets & Pipelines"}
                    icon={Icon.Bookmark}
                    shortcut={toggleSavedFilterShortcut}
                    onAction={() => setSavedOnly((prev) => !prev)}
                  />
                </ActionPanel>
              }
            />
          ))}
        </Grid.Section>
      ) : null}
      {sections.map((section) => (
        <Grid.Section
          key={section.key}
          title={section.title}
          subtitle={section.subtitle}
          inset={section.inset as Grid.Inset | undefined}
        >
          {section.items.map((cmd) => renderGridItem(cmd, section.itemPrefix))}
        </Grid.Section>
      ))}
    </Grid>
  );
}
