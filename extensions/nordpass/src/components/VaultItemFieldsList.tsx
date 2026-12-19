import {
  Action,
  ActionPanel,
  Clipboard,
  Icon,
  Keyboard,
  List,
  showHUD,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useState } from "react";
import { maskSecret } from "../lib/formatters";
import type { NordPassClient } from "../lib/nordpass-client";
import { NordPassCliError, type VaultField, type VaultItemDetail } from "../lib/types";

interface VaultItemFieldsListProps {
  item: VaultItemDetail;
  client: NordPassClient;
  primaryAction: "paste" | "copy";
  onVaultLocked: () => void;
  onUnauthenticated: () => void;
}

async function pasteField(field: VaultField): Promise<void> {
  await Clipboard.paste(field.value);
  await showHUD(`Pasted ${field.label}`);
}

async function copyField(field: VaultField): Promise<void> {
  await Clipboard.copy(field.value, { concealed: field.secret });
  await showHUD(`Copied ${field.label}`);
}

export function VaultItemFieldsList({
  item,
  client,
  primaryAction,
  onVaultLocked,
  onUnauthenticated,
}: VaultItemFieldsListProps) {
  const { pop } = useNavigation();
  const [currentItem, setCurrentItem] = useState<VaultItemDetail>(item);
  const [revealSecrets, setRevealSecrets] = useState(false);

  async function revalidateItem(): Promise<VaultItemDetail | null> {
    try {
      const fresh = await client.getItem(currentItem.id);
      setCurrentItem(fresh);
      return fresh;
    } catch (error) {
      if (error instanceof NordPassCliError && error.code === "VAULT_LOCKED") {
        setRevealSecrets(false);
        onVaultLocked();
        pop();
        await showToast({ style: Toast.Style.Failure, title: "NordPass vault is locked" });
        return null;
      }
      if (error instanceof NordPassCliError && error.code === "NOT_AUTHENTICATED") {
        setRevealSecrets(false);
        onUnauthenticated();
        pop();
        await showToast({ style: Toast.Style.Failure, title: "Not signed in to NordPass CLI" });
        return null;
      }
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to verify vault access",
        message: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  async function handleFieldAction(field: VaultField, mode: "paste" | "copy"): Promise<void> {
    const fresh = await revalidateItem();
    if (!fresh) {
      return;
    }
    const freshField = fresh.fields.find((f) => f.key === field.key && f.label === field.label);
    if (!freshField) {
      await showToast({ style: Toast.Style.Failure, title: `${field.label} is no longer available` });
      return;
    }
    if (mode === "paste") {
      await pasteField(freshField);
    } else {
      await copyField(freshField);
    }
  }

  async function handleToggleReveal(): Promise<void> {
    if (revealSecrets) {
      setRevealSecrets(false);
      return;
    }
    const fresh = await revalidateItem();
    if (fresh) {
      setRevealSecrets(true);
    }
  }

  return (
    <List navigationTitle={currentItem.title} searchBarPlaceholder={`Search fields in ${currentItem.title}...`}>
      {currentItem.fields.length === 0 ? (
        <List.EmptyView icon={Icon.Text} title="No fields available" description="This vault item has no fields." />
      ) : (
        currentItem.fields.map((field, index) => {
          const displayValue = field.secret && !revealSecrets ? maskSecret(field.value) : field.value;
          const singleLineValue = displayValue.replace(/\s+/g, " ").trim();

          const pasteAction = (
            <Action
              title={`Paste ${field.label}`}
              icon={Icon.TextCursor}
              onAction={() => void handleFieldAction(field, "paste")}
            />
          );
          const copyAction = (
            <Action
              title={`Copy ${field.label}`}
              icon={Icon.Clipboard}
              onAction={() => void handleFieldAction(field, "copy")}
            />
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
                    onAction={() => void handleToggleReveal()}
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
