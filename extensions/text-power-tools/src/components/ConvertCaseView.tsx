import { pasteShortcut, resetShortcut, togglePreviewShortcut, useAsInputShortcut, viewShortcut } from "./shortcuts";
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
import { describeResolvedInputSource, ResolvedInputSource } from "../lib/inputSource";
import { PipelineStep } from "../lib/pipelines";
import { getSafeFence } from "../lib/text";
import {
  convertCaseToCase,
  SELECTIVE_CASE_OPTIONS,
  SelectiveCaseType,
  detectSourceSelectiveCase,
} from "../lib/transforms/case/selectiveCase";
import { CommandDefinition } from "../lib/types";
import { ResultView } from "./ResultView";
import { deliverResult, executeCommandDefinition, readInputAndClipboard } from "./executor";
import { getTransformSettings } from "./settings";
import { getSavedCommandParams, resetCommandParams } from "./storage";

const MAX_PREVIEW_INPUT_CHARS = 2000;
const MAX_SUBTITLE_CHARS = 60;

interface ConvertCaseViewProps {
  command: CommandDefinition;
  initialInput?: string;
  chainSteps?: PipelineStep[];
  onUseAsInput?: (text: string) => void | boolean | Promise<void | boolean>;
  onExecuted?: (params?: Record<string, string>) => void;
}

interface TargetPreview {
  subtitle: string;
  markdown: string;
  output: string;
}

function formatSingleLineSubtitle(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const clipped = firstLine.length > MAX_SUBTITLE_CHARS ? `${firstLine.slice(0, MAX_SUBTITLE_CHARS)}…` : firstLine;
  return clipped || "(empty)";
}

export function ConvertCaseView({ command, initialInput, chainSteps, onUseAsInput, onExecuted }: ConvertCaseViewProps) {
  const { push, pop } = useNavigation();
  const hasInitialInput = initialInput !== undefined;

  const [inputText, setInputText] = useState<string>(initialInput ?? "");
  const [clipboardText, setClipboardText] = useState<string>("");
  const [resolvedSource, setResolvedSource] = useState<ResolvedInputSource>(hasInitialInput ? "selection" : "empty");
  const [isCustomInput, setIsCustomInput] = useState(false);
  const inputSourceLabel = isCustomInput ? "Custom" : describeResolvedInputSource(resolvedSource);
  const [isLoading, setIsLoading] = useState<boolean>(!hasInitialInput);
  const [fromCase, setFromCase] = useState<SelectiveCaseType>(() =>
    detectSourceSelectiveCase(initialInput ?? "", "snakeCase"),
  );
  const [showPreview, setShowPreview] = useState<boolean>(true);
  const [selectedItemId, setSelectedItemId] = useState<string | undefined>(undefined);
  const restoredSelectionRef = useRef<boolean>(false);
  const userChangedSourceRef = useRef<boolean>(false);
  const refreshSeqRef = useRef<number>(0);

  const loadInput = useCallback(async () => {
    const seq = ++refreshSeqRef.current;
    setIsLoading(true);
    try {
      const { input, clipboard, resolvedSource: nextSource } = await readInputAndClipboard();
      if (seq !== refreshSeqRef.current) {
        return;
      }
      setInputText(input);
      setClipboardText(clipboard);
      setResolvedSource(nextSource);
      setIsCustomInput(false);
      if (!userChangedSourceRef.current) {
        setFromCase(detectSourceSelectiveCase(input, "snakeCase"));
      }
    } finally {
      if (seq === refreshSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (hasInitialInput) {
      return;
    }
    void loadInput();
    return () => {
      refreshSeqRef.current += 1;
    };
  }, [hasInitialInput, loadInput]);

  const fromOption = useMemo(
    () => SELECTIVE_CASE_OPTIONS.find((opt) => opt.value === fromCase) ?? SELECTIVE_CASE_OPTIONS[0],
    [fromCase],
  );

  const targetOptions = useMemo(() => SELECTIVE_CASE_OPTIONS.filter((opt) => opt.value !== fromCase), [fromCase]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const saved = await getSavedCommandParams(command.id);
        if (cancelled || restoredSelectionRef.current || !saved?.toCase) {
          return;
        }
        if (targetOptions.some((opt) => opt.value === saved.toCase)) {
          restoredSelectionRef.current = true;
          setSelectedItemId(saved.toCase);
        }
      } catch {
        // Non-fatal
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [command.id, targetOptions]);

  async function handleResetToDefaults() {
    try {
      await resetCommandParams(command.id);
      userChangedSourceRef.current = false;
      setFromCase(detectSourceSelectiveCase(inputText, "snakeCase"));
      setSelectedItemId(undefined);
      await showToast({ style: Toast.Style.Success, title: "Reset to defaults" });
    } catch (err) {
      await showFailureToast(err, { title: "Failed to reset parameters" });
    }
  }

  const previews = useMemo(() => {
    const map = new Map<SelectiveCaseType, TargetPreview>();
    const settings = getTransformSettings();
    const isSample = inputText === "";
    const sampleText = `const ${fromOption.example} = 1;`;
    const baseInput = isSample ? sampleText : inputText;
    const isTruncated = baseInput.length > MAX_PREVIEW_INPUT_CHARS;
    const previewInput = isTruncated ? baseInput.slice(0, MAX_PREVIEW_INPUT_CHARS) : baseInput;

    for (const opt of targetOptions) {
      if (isLoading || opt.value !== (selectedItemId ?? targetOptions[0]?.value)) continue;
      if (command.kind !== "transform" && command.kind !== "generate") {
        map.set(opt.value, {
          subtitle: "",
          markdown: `### ${fromOption.title} → ${opt.title}`,
          output: "",
        });
        continue;
      }

      try {
        const res = runDefinition(command, {
          input: previewInput,
          clipboard: clipboardText,
          params: { fromCase, toCase: opt.value },
          settings,
        });
        const subtitle = isSample
          ? `e.g. ${formatSingleLineSubtitle(res.output)}`
          : formatSingleLineSubtitle(res.output);
        const outPreview = res.output.length > 600 ? `${res.output.slice(0, 600)}…` : res.output;
        const fence = getSafeFence(outPreview);
        const note = isSample
          ? `_Sample input: \`${sampleText}\`_`
          : isTruncated
            ? `_Previewed first ${MAX_PREVIEW_INPUT_CHARS} chars_`
            : "";
        const markdown = [
          `### ${fromOption.title} → ${opt.title}`,
          note,
          `${fence}text\n${outPreview || "(empty)"}\n${fence}`,
        ]
          .filter(Boolean)
          .join("\n\n");
        map.set(opt.value, { subtitle, markdown, output: res.output });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        map.set(opt.value, {
          subtitle: `Error: ${message}`,
          markdown: `### ${fromOption.title} → ${opt.title}\n\n**Preview Error:** ${message}`,
          output: "",
        });
      }
    }
    return map;
  }, [command, fromCase, fromOption, targetOptions, inputText, clipboardText, isLoading, selectedItemId]);

  const handleUseAsInput = async (
    text: string,
    fromResultView: boolean,
    params: Record<string, string>,
  ): Promise<boolean> => {
    if (onUseAsInput) {
      if (fromResultView) {
        pop();
      }
      const res = await onUseAsInput(text);
      return res !== false;
    }
    try {
      await launchCommand({
        name: "index",
        type: LaunchType.UserInitiated,
        context: { initialInput: text, initialChainInput: inputText, chainSteps: [{ commandId: command.id, params }] },
      });
      return true;
    } catch (err) {
      await showFailureToast(err, { title: "Failed to open Text Power Tools" });
      return false;
    }
  };

  function chooseOccurrences(toCase: SelectiveCaseType) {
    const matches: { word: string; line: number }[] = [];
    convertCaseToCase(inputText, fromCase, toCase, undefined, (word, line) => matches.push({ word, line }));
    if (!matches.length) return void showToast({ style: Toast.Style.Failure, title: "No matching identifiers" });
    push(
      <Form
        navigationTitle="Choose Identifiers"
        actions={
          <ActionPanel>
            <Action.SubmitForm
              title="Preview Selection"
              onSubmit={(values: { indices: string[] }) => {
                if (!values.indices?.length)
                  return void showToast({ style: Toast.Style.Failure, title: "Choose at least one match" });
                pop();
                void runTarget(toCase, "detail", values.indices.join(","));
              }}
            />
          </ActionPanel>
        }
      >
        <Form.TagPicker
          id="indices"
          title="Occurrences"
          placeholder="Choose by line and occurrence number"
          defaultValue={matches.map((_, i) => String(i + 1))}
        >
          {matches.map(({ word, line }, i) => (
            <Form.TagPicker.Item key={i} value={String(i + 1)} title={`#${i + 1} · Line ${line} · ${word}`} />
          ))}
        </Form.TagPicker>
      </Form>,
    );
  }

  async function runTarget(
    toCase: SelectiveCaseType,
    mode: "detail" | "paste" | "copy" | "useAsInput",
    occurrences = "",
  ) {
    const execParams = { fromCase, toCase, occurrences };
    try {
      const res = await executeCommandDefinition(command, execParams, inputText, clipboardText, { chainSteps });
      onExecuted?.(execParams);
      if (mode === "useAsInput") {
        await handleUseAsInput(res.output, false, execParams);
        return;
      }
      if (res.sideEffectOnly) {
        await deliverResult(command, res, "copy", { useHUD: false });
        return;
      }
      if (mode === "paste" || mode === "copy") {
        await deliverResult(command, res, mode, { useHUD: true });
      } else {
        const nextChain = chainSteps ? [...chainSteps, { commandId: command.id, params: execParams }] : undefined;
        push(
          <ResultView
            command={command}
            result={res}
            input={inputText}
            inputSourceLabel={inputSourceLabel}
            chainSteps={nextChain}
            onUseAsInput={(text) => handleUseAsInput(text, true, execParams)}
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
                const next = values.text ?? "";
                setInputText(next);
                setIsCustomInput(true);
                if (!userChangedSourceRef.current) {
                  setFromCase(detectSourceSelectiveCase(next, "snakeCase"));
                }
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

  return (
    <List
      navigationTitle={`${command.title} · ${inputSourceLabel}`}
      isLoading={isLoading}
      isShowingDetail={showPreview}
      selectedItemId={selectedItemId}
      onSelectionChange={(id) => {
        if (id) {
          restoredSelectionRef.current = true;
          setSelectedItemId(id);
        }
      }}
      searchBarPlaceholder="Search target casing..."
      searchBarAccessory={
        <List.Dropdown
          tooltip="Source Casing"
          value={fromCase}
          onChange={(val) => {
            userChangedSourceRef.current = true;
            setFromCase(val as SelectiveCaseType);
          }}
        >
          <List.Dropdown.Section title="Source Casing">
            {SELECTIVE_CASE_OPTIONS.map((opt) => (
              <List.Dropdown.Item key={opt.value} value={opt.value} title={opt.title} />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {targetOptions.map((opt) => {
        const preview = previews.get(opt.value);
        return (
          <List.Item
            key={opt.value}
            id={opt.value}
            title={opt.title}
            subtitle={showPreview ? undefined : preview?.subtitle}
            keywords={[opt.title, opt.value, opt.example, fromOption.title, command.title]}
            detail={showPreview ? <List.Item.Detail markdown={preview?.markdown ?? ""} /> : undefined}
            actions={
              <ActionPanel>
                {!isLoading && inputText ? (
                  <>
                    <Action
                      title="Paste Result"
                      shortcut={pasteShortcut}
                      icon={Icon.Document}
                      onAction={() => void runTarget(opt.value, "paste")}
                    />
                    <Action
                      title="Copy Result to Clipboard"
                      icon={Icon.Clipboard}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                      onAction={() => void runTarget(opt.value, "copy")}
                    />
                    <Action
                      title="View Full Result"
                      icon={Icon.Eye}
                      shortcut={viewShortcut}
                      onAction={() => void runTarget(opt.value, "detail")}
                    />
                    <Action
                      title="Choose Identifiers…"
                      icon={Icon.List}
                      onAction={() => chooseOccurrences(opt.value)}
                    />
                    <Action
                      title="Use Result as Input"
                      icon={Icon.ArrowClockwise}
                      shortcut={useAsInputShortcut}
                      onAction={() => void runTarget(opt.value, "useAsInput")}
                    />
                  </>
                ) : (
                  <Action title="Enter Input" icon={Icon.Pencil} onAction={openCustomInputEditor} />
                )}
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
                  title="Reset to Defaults"
                  icon={Icon.RotateAntiClockwise}
                  shortcut={resetShortcut}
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
