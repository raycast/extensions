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
import { useEffect, useRef, useState } from "react";
import { maskSecret } from "../lib/formatters";
import type { NordPassClient } from "../lib/nordpass-client";
import { NordPassCliError, type VaultField, type VaultItemDetail } from "../lib/types";

const LOCK_POLL_INTERVAL_MS = 15_000;
const AUTO_HIDE_REVEAL_MS = 60_000;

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
  const activeAbortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      activeAbortRef.current?.abort();
    };
  }, []);

  // Poll vault lock state while this view is open so externally locked vaults
  // immediately clear and dismiss the pushed field inspector.
  useEffect(() => {
    let cancelled = false;
    let pollController: AbortController | null = null;

    const checkStatus = async () => {
      pollController?.abort();
      const controller = new AbortController();
      pollController = controller;
      try {
        const status = await client.whoami({ signal: controller.signal });
        if (cancelled || controller.signal.aborted) {
          return;
        }
        if (!status.authenticated) {
          setRevealSecrets(false);
          onUnauthenticated();
          pop();
          return;
        }
        if (!status.vaultUnlocked) {
          setRevealSecrets(false);
          onVaultLocked();
          pop();
          await showToast({ style: Toast.Style.Failure, title: "NordPass vault is locked" });
        }
      } catch (error) {
        if (cancelled || (error instanceof NordPassCliError && error.code === "ABORTED")) {
          return;
        }
        if (error instanceof NordPassCliError && error.code === "VAULT_LOCKED") {
          setRevealSecrets(false);
          onVaultLocked();
          pop();
          await showToast({ style: Toast.Style.Failure, title: "NordPass vault is locked" });
        } else if (error instanceof NordPassCliError && error.code === "NOT_AUTHENTICATED") {
          setRevealSecrets(false);
          onUnauthenticated();
          pop();
        }
      }
    };

    const interval = setInterval(() => {
      void checkStatus();
    }, LOCK_POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(interval);
      pollController?.abort();
    };
  }, [client, onUnauthenticated, onVaultLocked, pop]);

  // Auto-hide revealed secrets after 60s so plaintext does not linger on screen.
  useEffect(() => {
    if (!revealSecrets) {
      return;
    }
    const timer = setTimeout(() => {
      if (mountedRef.current) {
        setRevealSecrets(false);
      }
    }, AUTO_HIDE_REVEAL_MS);
    return () => clearTimeout(timer);
  }, [revealSecrets]);

  async function revalidateItem(): Promise<VaultItemDetail | null> {
    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;

    try {
      const fresh = await client.getItem(currentItem.id, { signal: controller.signal });
      if (!mountedRef.current || controller.signal.aborted) {
        return null;
      }
      setCurrentItem(fresh);
      return fresh;
    } catch (error) {
      if (!mountedRef.current || (error instanceof NordPassCliError && error.code === "ABORTED")) {
        return null;
      }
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
    if (fresh && mountedRef.current) {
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
