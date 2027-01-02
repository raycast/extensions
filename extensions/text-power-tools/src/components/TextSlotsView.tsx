import { pasteShortcut, togglePreviewShortcut, viewShortcut } from "./shortcuts";
import { Action, ActionPanel, Detail, Form, Icon, Keyboard, List, Toast, showToast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useState } from "react";
import { formatRelativeTimestamp } from "../lib/outputHistory";
import { pasteTextSlotCommand, setTextSlotCommand, spreadPasteCommand } from "../lib/registry/slots";
import { SlotMetadataMap } from "../lib/slotMeta";
import { getSafeFence } from "../lib/text";
import { CommandDefinition, ExecutionResult } from "../lib/types";
import { OptionListView } from "./OptionListView";
import { ResultView } from "./ResultView";
import { deliverResult, executeCommandDefinition, readInputAndClipboard } from "./executor";
import { getDirectCommandAction } from "./settings";
import { MAX_SLOT_ID, MIN_SLOT_ID, getSlotMetadataMap, getTextSlot, renameTextSlot, setTextSlot } from "./storage";

const SLOT_IDS = Array.from({ length: MAX_SLOT_ID - MIN_SLOT_ID + 1 }, (_, i) => MIN_SLOT_ID + i);

function formatStats(text: string): string {
  if (!text) {
    return "Empty";
  }
  const lines = text.split(/\r?\n/).length;
  return `${lines} ${lines === 1 ? "line" : "lines"} · ${text.length.toLocaleString("en-US")} chars`;
}

function formatSubtitle(text: string): string {
  if (!text) {
    return "Empty";
  }
  const first = text.split(/\r?\n/, 1)[0]?.trim() ?? "";
  return first.length > 48 ? `${first.slice(0, 48)}…` : first || "(whitespace)";
}

interface TextSlotsViewProps {
  initialInput?: string;
}

export function TextSlotsView({ initialInput }: TextSlotsViewProps) {
  const { push, pop } = useNavigation();
  const [slots, setSlots] = useState<Record<number, string>>({});
  const [previousSlots, setPreviousSlots] = useState<Record<number, string>>({});
  const [slotMeta, setSlotMeta] = useState<SlotMetadataMap>({});
  const [inputText, setInputText] = useState<string>(initialInput ?? "");
  const [clipText, setClipText] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [showPreview, setShowPreview] = useState<boolean>(true);

  const loadAll = useCallback(
    async (forceRefreshInput = false) => {
      setIsLoading(true);
      try {
        const [{ input, clipboard }, entries, loadedMeta] = await Promise.all([
          readInputAndClipboard(),
          Promise.all(SLOT_IDS.map(async (id) => [id, await getTextSlot(id)] as const)),
          getSlotMetadataMap().catch(() => ({}) as SlotMetadataMap),
        ]);
        const nextSlots: Record<number, string> = {};
        for (const [id, content] of entries) {
          nextSlots[id] = content;
        }
        setSlots(nextSlots);
        setSlotMeta(loadedMeta);
        if (forceRefreshInput || initialInput === undefined) {
          setInputText(input);
        }
        setClipText(clipboard);
      } finally {
        setIsLoading(false);
      }
    },
    [initialInput],
  );

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function saveToSlot(slotId: number, content: string, message?: string, options: { recordUndo?: boolean } = {}) {
    try {
      const prevValue = slots[slotId] ?? "";
      const nowMs = Date.now();
      await setTextSlot(slotId, content, nowMs);
      if (options.recordUndo !== false && prevValue !== content) {
        setPreviousSlots((prev) => ({ ...prev, [slotId]: prevValue }));
      }
      setSlots((prev) => ({ ...prev, [slotId]: content }));
      setSlotMeta((prev) => ({
        ...prev,
        [String(slotId)]: { ...prev[String(slotId)], updatedAt: nowMs },
      }));
      await showToast({
        style: Toast.Style.Success,
        title: message ?? `Saved to Text Slot ${slotId}`,
      });
    } catch (err) {
      await showFailureToast(err, { title: `Failed to update Slot ${slotId}` });
    }
  }

  async function handleUndoSlot(slotId: number) {
    if (!Object.prototype.hasOwnProperty.call(previousSlots, slotId)) {
      return;
    }
    const previousContent = previousSlots[slotId];
    await saveToSlot(slotId, previousContent, `Undid last change to Text Slot ${slotId}`, { recordUndo: false });
    setPreviousSlots((prev) => {
      const next = { ...prev };
      delete next[slotId];
      return next;
    });
  }

  function openRenameSlot(slotId: number) {
    const currentName = slotMeta[String(slotId)]?.name ?? "";
    push(
      <Form
        navigationTitle={`Rename Text Slot ${slotId}`}
        actions={
          <ActionPanel>
            <Action.SubmitForm
              title="Save Slot Name"
              icon={Icon.Pencil}
              onSubmit={async (values: { name: string }) => {
                try {
                  const nextMeta = await renameTextSlot(slotId, values.name ?? "");
                  setSlotMeta(nextMeta);
                  await showToast({
                    style: Toast.Style.Success,
                    title: values.name?.trim() ? `Renamed Slot ${slotId}` : `Cleared Slot ${slotId} name`,
                  });
                  pop();
                } catch (err) {
                  await showFailureToast(err, { title: `Failed to rename Slot ${slotId}` });
                }
              }}
            />
          </ActionPanel>
        }
      >
        <Form.TextField
          id="name"
          title={`Slot ${slotId} Name`}
          defaultValue={currentName}
          placeholder="e.g. Email Signature, SQL Header"
          autoFocus
        />
      </Form>,
    );
  }

  function openAppendSlot(slotId: number) {
    const defaultAddition = inputText || clipText;
    push(
      <Form
        navigationTitle={`Append to Text Slot ${slotId}`}
        actions={
          <ActionPanel>
            <Action.SubmitForm
              title={`Append to Slot ${slotId}`}
              icon={Icon.Plus}
              onSubmit={async (values: { content: string; separator: string }) => {
                const incoming = values.content ?? "";
                const separator = values.separator !== undefined ? values.separator : "\n";
                const existing = slots[slotId] ?? "";
                const nextContent = existing ? `${existing}${separator}${incoming}` : incoming;
                await saveToSlot(slotId, nextContent, `Appended to Text Slot ${slotId}`);
                pop();
              }}
            />
          </ActionPanel>
        }
      >
        <Form.TextField
          id="separator"
          title="Separator"
          defaultValue={"\n"}
          placeholder="Separator between existing and appended text"
        />
        <Form.TextArea
          id="content"
          title="Text to Append"
          defaultValue={defaultAddition}
          placeholder="Text to append to this slot..."
        />
      </Form>,
    );
  }

  async function deliverSlot(slotId: number, mode: "paste" | "copy") {
    const content = slots[slotId] ?? "";
    if (!content) {
      await showFailureToast(`Text Slot ${slotId} is empty.`, { title: "Slot is Empty" });
      return;
    }
    try {
      const res: ExecutionResult = { output: content, message: `Text Slot ${slotId}` };
      await deliverResult(pasteTextSlotCommand, res, mode, { useHUD: true });
    } catch (err) {
      await showFailureToast(err, { title: `Failed to ${mode} Slot ${slotId}` });
    }
  }

  function openEditSlot(slotId: number) {
    push(
      <Form
        navigationTitle={`Edit Text Slot ${slotId}`}
        actions={
          <ActionPanel>
            <Action.SubmitForm
              title={`Save Slot ${slotId}`}
              icon={Icon.SaveDocument}
              onSubmit={async (values: { content: string }) => {
                await saveToSlot(slotId, values.content ?? "");
                pop();
              }}
            />
          </ActionPanel>
        }
      >
        <Form.TextArea
          id="content"
          title={`Slot ${slotId} Content`}
          defaultValue={slots[slotId] ?? ""}
          placeholder="Enter persistent text snippet..."
        />
      </Form>,
    );
  }

  function openViewSlot(slotId: number) {
    const content = slots[slotId] ?? "";
    const meta = slotMeta[String(slotId)];
    const title = meta?.name ? `Text Slot ${slotId} · ${meta.name}` : `Text Slot ${slotId}`;
    push(
      <ResultView
        command={{ ...pasteTextSlotCommand, title }}
        result={{ output: content, message: formatStats(content) }}
        statusLabel="Source"
      />,
    );
  }

  return (
    <List
      navigationTitle="Text Slots & Spread Paste"
      isLoading={isLoading}
      isShowingDetail={showPreview}
      searchBarPlaceholder="Filter text slots or spread paste..."
    >
      <List.Section title="Persistent Text Slots (1–5)">
        {SLOT_IDS.map((slotId) => {
          const content = slots[slotId] ?? "";
          const meta = slotMeta[String(slotId)];
          const slotName = meta?.name;
          const updatedLabel = meta?.updatedAt ? formatRelativeTimestamp(meta.updatedAt) : undefined;
          const displayTitle = slotName ? `Slot ${slotId} · ${slotName}` : `Slot ${slotId}`;
          const isEmpty = content.length === 0;
          const preview = content.length > 2000 ? `${content.slice(0, 2000)}…` : content;
          const fence = getSafeFence(preview);
          const metaLine = [formatStats(content), updatedLabel ? `Updated ${updatedLabel}` : ""]
            .filter(Boolean)
            .join(" · ");
          const markdown = isEmpty
            ? `### ${displayTitle}\n\n_(empty — use Save Selection / Clipboard or Edit Slot Content from Actions)_${updatedLabel ? `\n\n_Updated ${updatedLabel}_` : ""}`
            : `### ${displayTitle}\n\n_${metaLine}_\n\n${fence}text\n${preview}\n${fence}`;

          const accessories: List.Item.Accessory[] = [];
          if (!showPreview) {
            if (updatedLabel) {
              accessories.push({ text: updatedLabel });
            }
            accessories.push({ text: isEmpty ? "Empty" : formatStats(content) });
          }

          return (
            <List.Item
              key={`slot-${slotId}`}
              id={`slot-${slotId}`}
              title={displayTitle}
              subtitle={showPreview ? undefined : formatSubtitle(content)}
              keywords={[`slot ${slotId}`, String(slotId), ...(slotName ? [slotName] : [])]}
              icon={isEmpty ? Icon.Circle : Icon.Tray}
              accessories={accessories.length > 0 ? accessories : undefined}
              detail={showPreview ? <List.Item.Detail markdown={markdown} /> : undefined}
              actions={
                <ActionPanel>
                  {isEmpty ? (
                    <>
                      <Action
                        title="Save Selection / Clipboard to Slot"
                        icon={Icon.SaveDocument}
                        shortcut={Keyboard.Shortcut.Common.Save}
                        onAction={() => void saveToSlot(slotId, inputText || clipText)}
                      />
                      <Action
                        title="Edit Slot Content"
                        icon={Icon.Pencil}
                        shortcut={Keyboard.Shortcut.Common.Edit}
                        onAction={() => openEditSlot(slotId)}
                      />
                      <Action title="Rename Slot" icon={Icon.Tag} onAction={() => openRenameSlot(slotId)} />
                    </>
                  ) : (
                    <>
                      <Action
                        title="Paste Slot"
                        shortcut={pasteShortcut}
                        icon={Icon.Document}
                        onAction={() => void deliverSlot(slotId, "paste")}
                      />
                      <Action
                        title="Copy Slot to Clipboard"
                        icon={Icon.Clipboard}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                        onAction={() => void deliverSlot(slotId, "copy")}
                      />
                      <Action
                        title="View Full Slot"
                        icon={Icon.Eye}
                        shortcut={viewShortcut}
                        onAction={() => openViewSlot(slotId)}
                      />
                      <Action
                        title="Save Selection / Clipboard to Slot"
                        icon={Icon.SaveDocument}
                        shortcut={Keyboard.Shortcut.Common.Save}
                        onAction={() => void saveToSlot(slotId, inputText || clipText)}
                      />
                      <Action title="Append to Slot" icon={Icon.Plus} onAction={() => openAppendSlot(slotId)} />
                      <Action
                        title="Edit Slot Content"
                        icon={Icon.Pencil}
                        shortcut={Keyboard.Shortcut.Common.Edit}
                        onAction={() => openEditSlot(slotId)}
                      />
                      <Action title="Rename Slot" icon={Icon.Tag} onAction={() => openRenameSlot(slotId)} />
                      {Object.prototype.hasOwnProperty.call(previousSlots, slotId) ? (
                        <Action
                          title="Undo Last Slot Change"
                          icon={Icon.Undo}
                          onAction={() => void handleUndoSlot(slotId)}
                        />
                      ) : null}
                      <Action
                        title="Clear Slot"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        shortcut={Keyboard.Shortcut.Common.Remove}
                        onAction={() => void saveToSlot(slotId, "", `Cleared Text Slot ${slotId}`)}
                      />
                    </>
                  )}
                  {isEmpty && Object.prototype.hasOwnProperty.call(previousSlots, slotId) ? (
                    <Action
                      title="Undo Last Slot Change"
                      icon={Icon.Undo}
                      onAction={() => void handleUndoSlot(slotId)}
                    />
                  ) : null}
                  <Action
                    title={showPreview ? "Hide Preview" : "Show Preview"}
                    icon={Icon.Sidebar}
                    shortcut={togglePreviewShortcut}
                    onAction={() => setShowPreview((prev) => !prev)}
                  />
                  <Action
                    title="Refresh Slots & Selection"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={() => void loadAll(true)}
                  />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
      <List.Section title="Clipboard Tools">
        <List.Item
          id="spread-paste"
          title="Spread Paste from Clipboard"
          subtitle={showPreview ? undefined : "Replace lines with clipboard lines"}
          icon={Icon.Clipboard}
          detail={
            showPreview ? (
              <List.Item.Detail
                markdown={`### Spread Paste from Clipboard\n\nReplaces lines in your selection with lines from your clipboard (once or repeating).`}
              />
            ) : undefined
          }
          actions={
            <ActionPanel>
              <Action
                title="Open Spread Paste"
                icon={Icon.List}
                onAction={() =>
                  push(
                    <OptionListView command={spreadPasteCommand} initialInput={inputText} clipboardText={clipText} />,
                  )
                }
              />
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}

interface TextSlotsDirectCommandProps {
  command: CommandDefinition;
  inlineArguments?: Partial<Record<string, string>>;
}

export function TextSlotsDirectCommand({ command, inlineArguments }: TextSlotsDirectCommandProps) {
  const hasSlotArg = Boolean(inlineArguments?.slot && inlineArguments.slot.trim() !== "");
  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "manager"; input: string }
    | { status: "result"; result: ExecutionResult; input: string }
    | { status: "done"; message: string }
    | { status: "error"; message: string }
  >({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { input, clipboard } = await readInputAndClipboard();
      if (cancelled) {
        return;
      }
      if (!hasSlotArg) {
        setState({ status: "manager", input });
        return;
      }
      try {
        const params: Record<string, string> = {
          slot: inlineArguments?.slot ?? "1",
          ...(inlineArguments?.content !== undefined ? { content: inlineArguments.content } : {}),
          ...(inlineArguments?.mode !== undefined ? { mode: inlineArguments.mode } : {}),
          ...(inlineArguments?.separator !== undefined ? { separator: inlineArguments.separator } : {}),
        };
        const res = await executeCommandDefinition(command, params, input, clipboard);
        if (cancelled) {
          return;
        }
        const action = getDirectCommandAction();
        if (res.sideEffectOnly) {
          await deliverResult(command, res, "paste", { useHUD: true });
          if (!cancelled) {
            setState({ status: "done", message: res.message ?? command.title });
          }
        } else if (action === "paste" && !res.warning) {
          await deliverResult(command, res, "paste", { useHUD: true });
          if (!cancelled) {
            setState({ status: "done", message: res.message ?? `Pasted: ${command.title}` });
          }
        } else {
          setState({ status: "result", result: res, input });
        }
      } catch (err) {
        if (!cancelled) {
          setState({ status: "error", message: err instanceof Error ? err.message : String(err) });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    command,
    hasSlotArg,
    inlineArguments?.slot,
    inlineArguments?.content,
    inlineArguments?.mode,
    inlineArguments?.separator,
  ]);

  if (state.status === "loading") {
    return <Detail isLoading markdown={`Loading **${command.title}**...`} />;
  }
  if (state.status === "manager") {
    return <TextSlotsView initialInput={state.input} />;
  }
  if (state.status === "error") {
    return <Detail markdown={`### Error running ${command.title}\n\n${state.message}`} />;
  }
  if (state.status === "done") {
    return <Detail markdown={`### ${command.title}\n\n${state.message}`} />;
  }
  return (
    <ResultView
      command={command === setTextSlotCommand ? setTextSlotCommand : pasteTextSlotCommand}
      result={state.result}
      input={undefined}
    />
  );
}
