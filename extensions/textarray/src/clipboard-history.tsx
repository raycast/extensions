import { useEffect, useState } from "react";
import {
  Action,
  ActionPanel,
  Clipboard,
  Icon,
  List,
  useNavigation,
} from "@raycast/api";

/** Raycast keeps the last six clipboard items reachable by offset 0–5. */
const OFFSETS = [0, 1, 2, 3, 4, 5];

function preview(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > 80 ? `${flat.slice(0, 79)}…` : flat;
}

/** Pick one of the recent clipboard items as the input for the tools. */
export function ClipboardHistory(props: { onPick: (text: string) => void }) {
  const { pop } = useNavigation();
  const [items, setItems] = useState<
    { offset: number; text: string }[] | undefined
  >();

  useEffect(() => {
    Promise.all(
      OFFSETS.map(async (offset) => {
        try {
          return { offset, text: (await Clipboard.readText({ offset })) ?? "" };
        } catch {
          return { offset, text: "" };
        }
      }),
    ).then((all) => setItems(all.filter((i) => i.text)));
  }, []);

  return (
    <List
      isLoading={items === undefined}
      navigationTitle="Clipboard history"
      searchBarPlaceholder="Pick the text to run tools on…"
    >
      {items?.length === 0 ? (
        <List.EmptyView
          title="No text in the clipboard history"
          description="Copy some text first."
        />
      ) : null}
      {items?.map((item) => (
        <List.Item
          key={item.offset}
          icon={Icon.Clipboard}
          title={preview(item.text)}
          accessories={[
            { text: `${item.text.length} chars` },
            ...(item.offset === 0 ? [{ tag: "latest" }] : []),
          ]}
          actions={
            <ActionPanel>
              <Action
                title="Use as Input"
                icon={Icon.ArrowRight}
                onAction={() => {
                  props.onPick(item.text);
                  pop();
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
