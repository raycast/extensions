import {
  Action,
  ActionPanel,
  Clipboard,
  Form,
  Icon,
  Keyboard,
  List,
  Toast,
  getSelectedText,
  showHUD,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useEffect, useMemo, useState } from "react";
import { ALL_COMMANDS, getCommandsByCategories } from "../lib/commands";
import { COMMAND_ICONS } from "../lib/icons";
import { CATEGORY_LABELS, CommandCategoryId, CommandDefinition } from "../lib/types";
import { ParameterForm } from "./ParameterForm";
import { ResultView } from "./ResultView";
import { executeCommandDefinition, pasteResultPreservingClipboard } from "./executor";
import { getTransformSettings } from "./settings";

type InputSource = "selection" | "clipboard" | "custom";

interface CommandBrowserProps {
  categories?: CommandCategoryId[];
  navigationTitle?: string;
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

export function CommandBrowser({ categories, navigationTitle, initialInput }: CommandBrowserProps) {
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

  const grouped = useMemo(() => {
    const map = new Map<CommandCategoryId, CommandDefinition[]>();
    for (const cmd of commands) {
      const list = map.get(cmd.category) ?? [];
      list.push(cmd);
      map.set(cmd.category, list);
    }
    return Array.from(map.entries());
  }, [commands]);

  async function refreshInput(nextSource: InputSource) {
    setIsLoading(true);
    try {
      const clip = (await Clipboard.readText()) ?? "";
      setClipboardText(clip);

      if (nextSource === "custom") {
        setInputText(customText);
      } else if (nextSource === "clipboard") {
        setInputText(clip);
      } else {
        try {
          const selected = await getSelectedText();
          setInputText(selected || clip);
        } catch {
          setInputText(clip);
        }
      }
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void refreshInput(source);
  }, [source]);

  function handleUseAsInput(text: string) {
    setCustomText(text);
    setInputText(text);
    setSource("custom");
  }

  async function runDirect(cmd: CommandDefinition, mode: "detail" | "paste" | "copy") {
    try {
      const effectiveInput = source === "custom" ? customText : inputText;
      const res = await executeCommandDefinition(cmd, {}, effectiveInput, clipboardText, { useHUD: false });
      if (!res) {
        return;
      }
      if (cmd.kind === "clearHistory" || cmd.kind === "setSlot") {
        return;
      }
      if (mode === "paste") {
        await pasteResultPreservingClipboard(res);
        await showHUD(res.message ?? `Pasted: ${cmd.title}`);
      } else if (mode === "copy") {
        await Clipboard.copy(res.output);
        await showHUD(res.message ?? `Copied: ${cmd.title}`);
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
      await showToast({
        style: Toast.Style.Failure,
        title: "Command failed",
        message: err instanceof Error ? err.message : String(err),
      });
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
        <Form.TextArea id="text" title="Input Text" defaultValue={source === "custom" ? customText : inputText} />
      </Form>,
    );
  }

  function buildPreviewMarkdown(cmd: CommandDefinition): string {
    const hasParams = (cmd.parameters?.length ?? 0) > 0;
    const effectiveInput = source === "custom" ? customText : inputText;
    const inputPreview = effectiveInput.length > 400 ? `${effectiveInput.slice(0, 400)}…` : effectiveInput;

    const lines = [
      `### ${cmd.title}`,
      `\`${cmd.id}\``,
      cmd.note ? `> ${cmd.note}` : "",
      hasParams
        ? `**Parameters:** ${cmd.parameters!.map((p) => `\`${p.label}\``).join(", ")}`
        : "**Parameters:** None (runs immediately)",
    ];

    if (cmd.kind === "transform" && !hasParams) {
      try {
        const res = cmd.execute({
          input: effectiveInput,
          clipboard: clipboardText,
          params: {},
          settings: getTransformSettings(),
        });
        const outPreview = res.output.length > 600 ? `${res.output.slice(0, 600)}…` : res.output;
        lines.push(`**Preview Output:**\n\`\`\`text\n${outPreview || "(empty)"}\n\`\`\``);
      } catch (err) {
        lines.push(`**Preview Error:** ${err instanceof Error ? err.message : String(err)}`);
      }
    } else if (cmd.kind === "transform") {
      lines.push(`**Current Input:**\n\`\`\`text\n${inputPreview || "(empty)"}\n\`\`\``);
    }

    return lines.filter(Boolean).join("\n\n");
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showPreview}
      navigationTitle={navigationTitle ?? "Text Power Tools"}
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
                title={cmd.title}
                subtitle={showPreview ? undefined : cmd.id.replace("textPowerTools.", "")}
                icon={COMMAND_ICONS[cmd.id] ? { source: COMMAND_ICONS[cmd.id] } : getCategoryIcon(cmd.category)}
                keywords={[...(cmd.keywords ?? []), cmd.title, cmd.id, CATEGORY_LABELS[cmd.category]]}
                accessories={showPreview ? undefined : accessories}
                detail={showPreview ? <List.Item.Detail markdown={buildPreviewMarkdown(cmd)} /> : undefined}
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
                              initialInput={source === "custom" ? customText : inputText}
                              onExecute={(params, override) =>
                                executeCommandDefinition(
                                  cmd,
                                  params,
                                  override ?? (source === "custom" ? customText : inputText),
                                  clipboardText,
                                  { useHUD: false },
                                )
                              }
                              onUseAsInput={(text) => {
                                handleUseAsInput(text);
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
                      shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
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
