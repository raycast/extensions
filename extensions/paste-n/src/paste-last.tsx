import {
  Action,
  ActionPanel,
  Clipboard,
  getPreferenceValues,
  Icon,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { useRef, useState } from "react";
import { FAILURE_MESSAGES } from "./constants";
import {
  createPaste,
  decodeSeparator,
  parsePasteOrder,
  pasteOrderOptions,
  type ClipboardPort,
} from "./index";

const clipboard: ClipboardPort = Object.freeze({
  readText: (offset: number) => Clipboard.readText({ offset }),
  pasteText: Clipboard.paste,
});

function getPasteSettings() {
  const preferences = getPreferenceValues<Preferences.PasteLast>();
  return {
    defaultOrder: parsePasteOrder(preferences.pasteOrder),
    separator: decodeSeparator(preferences.itemSeparator),
  };
}

export default function PasteLast() {
  const { defaultOrder, separator } = getPasteSettings();
  const { counts, pasteLast } = createPaste(clipboard, { separator });
  const [order, setOrder] = useState(defaultOrder);
  // A synchronous guard prevents duplicate effects before React renders the loading state.
  const inFlight = useRef(false);
  const [isLoading, setIsLoading] = useState(false);

  async function handlePaste(count: number) {
    if (order === undefined || inFlight.current) return;

    inFlight.current = true;
    setIsLoading(true);

    try {
      const result = await pasteLast(count, order);
      if (!result.ok) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Could Not Paste",
          message: FAILURE_MESSAGES[result.reason],
        });
      }
    } finally {
      inFlight.current = false;
      setIsLoading(false);
    }
  }

  if (defaultOrder === undefined || order === undefined) {
    return (
      <List>
        <List.EmptyView
          title="Invalid Paste Order"
          description="Select a valid default paste order in extension settings, then reopen the command."
          actions={
            <ActionPanel>
              <Action title="Open Extension Preferences" onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List
      searchBarPlaceholder="Type the number of items"
      isLoading={isLoading}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Paste Order"
          value={order}
          onChange={(value) => setOrder(parsePasteOrder(value))}
          storeValue={false}
        >
          {pasteOrderOptions(defaultOrder).map(({ value, title }) => (
            <List.Dropdown.Item key={value} value={value} title={title} />
          ))}
        </List.Dropdown>
      }
    >
      <List.EmptyView title="No Matching Count" description="Choose a supported number of items." />
      {counts.map((count) => (
        <List.Item
          key={count}
          id={String(count)}
          icon={Icon.Clipboard}
          title={`Paste Last ${count} Items`}
          actions={
            <ActionPanel>
              <Action
                title="Paste Items"
                icon={Icon.Clipboard}
                onAction={() => handlePaste(count)}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
