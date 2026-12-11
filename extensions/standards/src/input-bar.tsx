import { Action, ActionPanel, List } from "@raycast/api";
import { useRef, useState } from "react";
import { glyph, tile } from "./icons";

interface Props {
  placeholder: string;
  icon: string;
  color: string;
  title: string;
  hint: string;
  actionTitle: string;
  navigationTitle?: string;
  onSubmit: (text: string) => Promise<void>;
}

/** One text input, typed in Raycast's own search bar: its large text, no form field. */
/** A transparent image: the empty state shows only text. */
const NO_ICON = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>').toString("base64")}`;

export function InputBar({ placeholder, icon, color, title, hint, actionTitle, navigationTitle, onSubmit }: Props) {
  const [text, setText] = useState("");
  const value = text.trim();
  const busy = useRef(false);
  const [isSending, setSending] = useState(false);

  async function submit() {
    if (busy.current) return;
    busy.current = true;
    setSending(true);
    try {
      await onSubmit(value);
    } finally {
      busy.current = false;
      setSending(false);
    }
  }

  return (
    <List
      isLoading={isSending}
      onSearchTextChange={setText}
      searchBarPlaceholder={placeholder}
      navigationTitle={navigationTitle}
    >
      {value ? (
        <List.Item
          icon={tile(icon, color)}
          title={value}
          subtitle={actionTitle}
          actions={
            <ActionPanel>
              <Action title={actionTitle} icon={glyph(icon)} onAction={submit} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView icon={NO_ICON} title={title} description={hint} />
      )}
    </List>
  );
}
