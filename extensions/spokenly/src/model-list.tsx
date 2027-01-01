import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { getRecentModels } from "./lib/models";
import { tryReadJSONPref } from "./lib/plist";
import { openSpokenlyURL } from "./lib/urls";

interface ModelListProps {
  prefKey: "transcriptionModelID" | "fileTranscriptionVoiceModelID";
  pickerURL: string;
  pickerTitle: string;
}

async function loadModelSelection(prefKey: ModelListProps["prefKey"]) {
  const stored = tryReadJSONPref<unknown>(prefKey);
  const currentId = typeof stored === "string" ? stored : "";
  return { currentId, models: getRecentModels(currentId) };
}

export default function ModelList({
  prefKey,
  pickerURL,
  pickerTitle,
}: ModelListProps) {
  const { isLoading, data, error, revalidate } = usePromise(
    loadModelSelection,
    [prefKey],
    {
      onError: () => undefined,
    },
  );

  async function openPicker() {
    try {
      await openSpokenlyURL(pickerURL);
    } catch (failure) {
      await showFailureToast(failure, { title: "Could not open Spokenly" });
    }
  }

  const pickerAction = (
    <Action title={pickerTitle} icon={Icon.Gear} onAction={openPicker} />
  );
  const refreshAction = (
    <Action
      title="Refresh Models"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search recently used Spokenly models…"
    >
      {!isLoading && !data?.models.length && (
        <List.EmptyView
          title={
            error ? "Could Not Read Spokenly Settings" : "No Recent Models"
          }
          description="Open Spokenly to choose from the models available on this Mac."
          icon={Icon.Microphone}
          actions={
            <ActionPanel>
              {pickerAction}
              {refreshAction}
            </ActionPanel>
          }
        />
      )}
      {data?.models.map((model) => {
        const accessories: List.Item.Accessory[] = [];
        if (model.id === data.currentId)
          accessories.push({ text: "Saved Selection", icon: Icon.Checkmark });
        if (model.local === true) accessories.push({ tag: "On Device" });
        if (model.local === false)
          accessories.push({ tag: model.requiresAPIKey ? "API Key" : "Cloud" });
        if (model.local === undefined && model.requiresAPIKey)
          accessories.push({ tag: "API Key" });
        return (
          <List.Item
            key={model.id}
            title={model.label}
            subtitle={model.provider}
            accessories={accessories}
            actions={
              <ActionPanel>
                {pickerAction}
                <Action.CopyToClipboard
                  title="Copy Model ID"
                  content={model.id}
                />
                {refreshAction}
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
