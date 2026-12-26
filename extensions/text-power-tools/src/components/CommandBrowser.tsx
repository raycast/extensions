import { Action, ActionPanel, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ALL_COMMANDS, getCommandsByCategories } from "../lib/commands";
import { runDefinition } from "../lib/execute";
import { COMMAND_ICONS } from "../lib/icons";
import { getSafeFence } from "../lib/text";
import { CATEGORY_LABELS, CommandCategoryId, CommandDefinition } from "../lib/types";
import { ParameterForm } from "./ParameterForm";
import { ResultView } from "./ResultView";
import { deliverResult, executeCommandDefinition, readInputAndClipboard } from "./executor";
import { getTransformSettings } from "./settings";

type InputSource = "selection" | "clipboard" | "custom";

const MAX_PREVIEW_INPUT_CHARS = 2000;

interface CommandBrowserProps {
  categories?: CommandCategoryId[];
  initialInput?: string;
}

function getCategoryIcon(category: CommandCategoryId): Icon {
  switch (category) {
    case "FilterLines":
      return Icon.Filter;
    case "ExtractInfo":
      return Icon.MagnifyingGlass;
    case "Pad":
    case "SeparateWords":
    case "Trim":
      return Icon.TextCursor;
    case "FormatContentAsTable":
      return Icon.AppWindowGrid3x3;
    case "ChangeLetters":
      return Icon.Text;
    case "Join":
      return Icon.Link;
    case "Sort":
      return Icon.ArrowUpCircle;
    case "GenerateFakeData":
      return Icon.Wand;
    case "InsertFacts":
      return Icon.Calendar;
    case "InsertNumbers":
    case "InsertLineNumbers":
      return Icon.Hashtag;
    case "InsertSeries":
      return Icon.List;
    case "Paste":
      return Icon.Clipboard;
    case "TextSlot":
      return Icon.Tray;
    case "Converter":
    case "IncreaseDecrease":
      return Icon.Switch;
    case "Encoder":
      return Icon.Code;
    case "Selection":
      return Icon.CopyClipboard;
    case "Remove":
      return Icon.Trash;
  }
}

function buildPreviewMarkdown(cmd: CommandDefinition, effectiveInput: string, clipboardText: string): string {
  const hasParams = (cmd.parameters?.length ?? 0) > 0;
  const isInputTruncated = effectiveInput.length > MAX_PREVIEW_INPUT_CHARS;
  const truncatedInput = isInputTruncated ? effectiveInput.slice(0, MAX_PREVIEW_INPUT_CHARS) : effectiveInput;
  const inputPreview = effectiveInput.length > 400 ? `${effectiveInput.slice(0, 400)}…` : effectiveInput;

  const lines = [
    `### ${cmd.title}`,
    `\`${cmd.id}\``,
    hasParams
      ? `**Parameters:** ${cmd.parameters!.map((p) => `\`${p.label}\``).join(", ")}`
      : "**Parameters:** None (runs immediately)",
  ];

  if (cmd.kind === "transform" && !hasParams) {
    try {
      const res = runDefinition(cmd, {
        input: truncatedInput,
        clipboard: clipboardText,
        params: {},
        settings: getTransformSettings(),
      });
      const outPreview = res.output.length > 600 ? `${res.output.slice(0, 600)}…` : res.output;
      const truncationNote = isInputTruncated ? ` _(previewed first ${MAX_PREVIEW_INPUT_CHARS} chars)_` : "";
      const fence = getSafeFence(outPreview);
      lines.push(`**Preview Output:**${truncationNote}\n${fence}text\n${outPreview || "(empty)"}\n${fence}`);
    } catch (err) {
      lines.push(`**Preview Error:** ${err instanceof Error ? err.message : String(err)}`);
    }
  } else if (cmd.kind === "transform") {
    const fence = getSafeFence(inputPreview);
    lines.push(`**Current Input:**\n${fence}text\n${inputPreview || "(empty)"}\n${fence}`);
  }

  return lines.filter(Boolean).join("\n\n");
}

export function CommandBrowser({ categories, initialInput }: CommandBrowserProps) {
  const { push, pop } = useNavigation();
  const hasInitialInput = initialInput !== undefined;
  const [source, setSource] = useState<InputSource>(hasInitialInput ? "custom" : "selection");
  const [inputText, setInputText] = useState<string>(initialInput ?? "");
  const [clipboardText, setClipboardText] = useState<string>("");
  const [customText, setCustomText] = useState<string>(initialInput ?? "");
  const [isLoading, setIsLoading] = useState<boolean>(!hasInitialInput);
  const [showPreview, setShowPreview] = useState<boolean>(false);

  const commands = useMemo(
    () => (categories && categories.length > 0 ? getCommandsByCategories(categories) : ALL_COMMANDS),
    [categories],
  );
  const [selectedCommandId, setSelectedCommandId] = useState<string | null>(commands[0]?.id ?? null);

  const customTextRef = useRef(customText);
  customTextRef.current = customText;
  const refreshSeqRef = useRef(0);

  const grouped = useMemo(() => {
    const map = new Map<CommandCategoryId, CommandDefinition[]>();
    for (const cmd of commands) {
      const list = map.get(cmd.category) ?? [];
      list.push(cmd);
      map.set(cmd.category, list);
    }
    return Array.from(map.entries());
  }, [commands]);

  const refreshInput = useCallback(async (nextSource: InputSource) => {
    const seq = ++refreshSeqRef.current;
    setIsLoading(true);
    try {
      const { input, clipboard } = await readInputAndClipboard({
        readSelection: nextSource === "selection",
      });
      if (seq !== refreshSeqRef.current) {
        return;
      }
      setClipboardText(clipboard);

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

  const selectedPreviewMarkdown = useMemo(() => {
    if (!showPreview || !selectedCommandId) {
      return "";
    }
    const cmd = commands.find((c) => c.id === selectedCommandId);
    if (!cmd) {
      return "";
    }
    return buildPreviewMarkdown(cmd, effectiveInput, clipboardText);
  }, [showPreview, selectedCommandId, effectiveInput, clipboardText, commands]);

  function handleUseAsInput(text: string) {
    setCustomText(text);
    setInputText(text);
    setSource("custom");
  }

  async function runDirect(cmd: CommandDefinition, mode: "detail" | "paste" | "copy") {
    try {
      const res = await executeCommandDefinition(cmd, {}, effectiveInput, clipboardText);
      if (res.sideEffectOnly) {
        await deliverResult(cmd, res, "copy", { useHUD: false });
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
            onUseAsInput={(text) => {
              handleUseAsInput(text);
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
                handleUseAsInput(values.text ?? "");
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

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showPreview}
      onSelectionChange={(id) => setSelectedCommandId(id ?? null)}
      searchBarPlaceholder={`Search ${commands.length} commands...`}
      searchBarAccessory={
        <List.Dropdown tooltip="Input Source" value={source} onChange={(val) => setSource(val as InputSource)}>
          <List.Dropdown.Item title="Selected Text (fallback: Clipboard)" value="selection" icon={Icon.TextSelection} />
          <List.Dropdown.Item title="Clipboard" value="clipboard" icon={Icon.Clipboard} />
          <List.Dropdown.Item title="Custom Input" value="custom" icon={Icon.Pencil} />
        </List.Dropdown>
      }
    >
      {grouped.map(([categoryId, cmds]) => (
        <List.Section key={categoryId} title={CATEGORY_LABELS[categoryId]} subtitle={`${cmds.length}`}>
          {cmds.map((cmd) => {
            const hasParams = (cmd.parameters?.length ?? 0) > 0;
            const accessories: List.Item.Accessory[] = [];
            if (hasParams) {
              accessories.push({ tag: "Params" });
            }
            if (cmd.kind === "generate") {
              accessories.push({ tag: "Insert" });
            }

            return (
              <List.Item
                key={cmd.id}
                id={cmd.id}
                title={cmd.title}
                subtitle={showPreview ? undefined : cmd.id.replace("textPowerTools.", "")}
                icon={COMMAND_ICONS[cmd.id] ? { source: COMMAND_ICONS[cmd.id] } : getCategoryIcon(cmd.category)}
                keywords={[...(cmd.keywords ?? []), cmd.title, cmd.id, CATEGORY_LABELS[cmd.category]]}
                accessories={showPreview ? undefined : accessories}
                detail={
                  showPreview && selectedCommandId === cmd.id ? (
                    <List.Item.Detail markdown={selectedPreviewMarkdown} />
                  ) : undefined
                }
                actions={
                  <ActionPanel>
                    {hasParams ? (
                      <Action
                        title="Configure & Run"
                        icon={Icon.Play}
                        onAction={() =>
                          push(
                            <ParameterForm
                              command={cmd}
                              navigationTitle={cmd.title}
                              initialInput={effectiveInput}
                              onExecute={(params, override) =>
                                executeCommandDefinition(cmd, params, override ?? effectiveInput, clipboardText)
                              }
                              onUseAsInput={(text) => {
                                handleUseAsInput(text);
                                pop();
                                pop();
                              }}
                            />,
                          )
                        }
                      />
                    ) : (
                      <>
                        <Action
                          title="Paste Result"
                          icon={Icon.Document}
                          onAction={() => void runDirect(cmd, "paste")}
                        />
                        <Action title="View Result" icon={Icon.Eye} onAction={() => void runDirect(cmd, "detail")} />
                        <Action
                          title="Copy Result to Clipboard"
                          icon={Icon.Clipboard}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                          onAction={() => void runDirect(cmd, "copy")}
                        />
                      </>
                    )}
                    <Action
                      title={showPreview ? "Hide Preview" : "Show Preview"}
                      icon={Icon.Sidebar}
                      shortcut={{
                        macOS: { modifiers: ["cmd", "shift"], key: "p" },
                        Windows: { modifiers: ["ctrl", "shift"], key: "p" },
                      }}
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
                      onAction={() => void refreshInput(source)}
                    />
                    <Action.CopyToClipboard
                      title="Copy Command ID"
                      content={cmd.id}
                      shortcut={Keyboard.Shortcut.Common.CopyName}
                    />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      ))}
    </List>
  );
}
