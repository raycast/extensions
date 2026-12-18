import { Action, ActionPanel, Clipboard, Icon, List, showHUD, Keyboard } from "@raycast/api";
import { useState } from "react";
import { maskSecret } from "../lib/formatters";
import type { VaultField, VaultItemDetail } from "../lib/types";

interface VaultItemFieldsListProps {
  item: VaultItemDetail;
  primaryAction: "paste" | "copy";
  initialRevealSecrets?: boolean;
}

async function pasteField(field: VaultField): Promise<void> {
  await Clipboard.paste(field.value);
  await showHUD(`Pasted ${field.label}`);
}

async function copyField(field: VaultField): Promise<void> {
  await Clipboard.copy(field.value, { concealed: field.secret });
  await showHUD(`Copied ${field.label}`);
}

export function VaultItemFieldsList({ item, primaryAction, initialRevealSecrets = false }: VaultItemFieldsListProps) {
  const [revealSecrets, setRevealSecrets] = useState(initialRevealSecrets);

  return (
    <List navigationTitle={item.title} searchBarPlaceholder={`Search fields in ${item.title}...`}>
      {item.fields.length === 0 ? (
        <List.EmptyView icon={Icon.Text} title="No fields available" description="This vault item has no fields." />
      ) : (
        item.fields.map((field, index) => {
          const displayValue = field.secret && !revealSecrets ? maskSecret(field.value) : field.value;
          const singleLineValue = displayValue.replace(/\s+/g, " ").trim();

          const pasteAction = (
            <Action title={`Paste ${field.label}`} icon={Icon.TextCursor} onAction={() => pasteField(field)} />
          );
          const copyAction = (
            <Action title={`Copy ${field.label}`} icon={Icon.Clipboard} onAction={() => copyField(field)} />
          );

          return (
            <List.Item
              key={`${field.key}-${field.label}-${index}`}
              title={field.label}
              subtitle={singleLineValue.length > 80 ? `${singleLineValue.slice(0, 80)}…` : singleLineValue}
              icon={field.secret ? Icon.Lock : field.isUrl ? Icon.Globe : Icon.Text}
              accessories={field.secret ? [{ tag: "Secret" }] : undefined}
              actions={
                <ActionPanel>
                  {primaryAction === "paste" ? (
                    <>
                      {pasteAction}
                      {copyAction}
                    </>
                  ) : (
                    <>
                      {copyAction}
                      {pasteAction}
                    </>
                  )}
                  {field.isUrl && /^https?:\/\//i.test(field.value) && (
                    <Action.OpenInBrowser
                      title="Open URL in Browser"
                      url={field.value}
                      shortcut={Keyboard.Shortcut.Common.Open}
                    />
                  )}
                  <Action
                    title={revealSecrets ? "Hide Secrets" : "Reveal Secrets"}
                    icon={revealSecrets ? Icon.EyeDisabled : Icon.Eye}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
                    onAction={() => setRevealSecrets((prev) => !prev)}
                  />
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}
