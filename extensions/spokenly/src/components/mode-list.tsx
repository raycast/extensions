import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  List,
  showHUD,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useRef } from "react";
import { loadModes, type DictationMode } from "../lib/modes";
import { modelLabel } from "../lib/models";
import {
  legacyStartURL,
  openSpokenlyURL,
  recordingURL,
  SPOKENLY_MODES_URL,
  startFromRaycast,
} from "../lib/urls";

export function ModeList({
  quickCommands = false,
}: {
  quickCommands?: boolean;
}) {
  const { data, error, isLoading, revalidate } = usePromise(loadModes, [], {
    onError: () => undefined,
  });
  const sending = useRef(false);
  const modes = (data ?? []).filter(
    (mode) => !(quickCommands && mode.legacy && mode.main),
  );

  async function run(action: "start" | "switch", mode?: DictationMode) {
    if (sending.current) return;
    sending.current = true;
    try {
      // Spokenly falls back to its default for an unknown mode ID.
      if (
        mode &&
        !(await loadModes()).some((current) => current.id === mode.id)
      ) {
        await revalidate();
        throw new Error("This mode is no longer available in Spokenly.");
      }
      const url = mode?.legacy
        ? legacyStartURL(mode.id)
        : recordingURL(action, mode?.id);
      if (action === "start") {
        await startFromRaycast(url);
      } else {
        await openSpokenlyURL(url);
        await showHUD(`Mode switch sent: ${mode?.name}`);
      }
    } catch (failure) {
      await showFailureToast(failure, {
        title:
          action === "start"
            ? "Could not start Spokenly dictation"
            : "Could not switch Spokenly mode",
      });
    } finally {
      sending.current = false;
    }
  }

  async function openModes() {
    try {
      await openSpokenlyURL(SPOKENLY_MODES_URL);
    } catch (failure) {
      await showFailureToast(failure, { title: "Could not open Spokenly" });
    }
  }

  const manageActions = (
    <>
      <Action
        title="Open Modes in Spokenly"
        icon={Icon.Gear}
        onAction={openModes}
      />
      <Action
        title="Refresh Modes"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    </>
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search Spokenly modes…">
      {!isLoading && !modes.length && (
        <List.EmptyView
          icon={Icon.Microphone}
          title={
            error ? "Could Not Read Spokenly Modes" : "No Spokenly Modes Found"
          }
          description={
            error?.message ??
            "Open the Modes tab in Spokenly, then refresh this list."
          }
          actions={
            <ActionPanel>
              {manageActions}
              <Action
                title="Start Default Dictation"
                icon={Icon.Microphone}
                onAction={() => run("start")}
              />
            </ActionPanel>
          }
        />
      )}
      {modes.map((mode) => {
        const url = mode.legacy
          ? legacyStartURL(mode.id)
          : recordingURL("start", mode.id);
        const description = mode.modelId
          ? modelLabel(mode.modelId)
          : (mode.description ?? "Default dictation model");
        const accessories: List.Item.Accessory[] = [];
        if (mode.main) accessories.push({ tag: "Default" });
        if (mode.usesAI)
          accessories.push({
            icon: Icon.Stars,
            tooltip: "Has AI instructions",
          });
        if (mode.sendsAfterPaste) accessories.push({ tag: "Paste and Send" });
        return (
          <List.Item
            key={mode.id}
            id={mode.id}
            icon={Icon.Microphone}
            title={mode.name}
            subtitle={description}
            keywords={[description, ...mode.triggers]}
            accessories={accessories}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action
                    title="Start Dictation"
                    icon={Icon.Microphone}
                    onAction={() => run("start", mode)}
                  />
                  <Action.CopyToClipboard
                    title="Copy Start Link"
                    content={url}
                  />
                </ActionPanel.Section>
                <ActionPanel.Section>
                  {!mode.legacy && (
                    <Action
                      title="Switch Mode"
                      icon={Icon.Switch}
                      onAction={() => run("switch", mode)}
                    />
                  )}
                  <Action.CopyToClipboard
                    title="Copy Mode ID"
                    content={mode.id}
                  />
                  {manageActions}
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
