import {
  Action,
  ActionPanel,
  Clipboard,
  Icon,
  openExtensionPreferences,
  showHUD,
  showToast,
  Toast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import type { NordPassClient } from "../lib/nordpass-client";
import { getPrimarySecretField, getTotpField, getUrlField, getUsernameField } from "../lib/parsers";
import { NordPassCliError, type VaultField, type VaultItemDetail, type VaultItemSummary } from "../lib/types";
import { VaultItemFieldsList } from "./VaultItemFieldsList";

interface VaultItemActionsProps {
  item: VaultItemSummary;
  cachedDetail?: VaultItemDetail;
  client: NordPassClient;
  primaryAction: "paste" | "copy";
  isShowingDetail: boolean;
  revealSecrets: boolean;
  onCacheDetail: (detail: VaultItemDetail) => void;
  onToggleDetail: () => void;
  onToggleReveal: () => void;
  onSync: () => void;
  onLock: () => void;
  onRefresh: () => void;
  onVaultLocked: () => void;
}

export function VaultItemActions({
  item,
  cachedDetail,
  client,
  primaryAction,
  isShowingDetail,
  revealSecrets,
  onCacheDetail,
  onToggleDetail,
  onToggleReveal,
  onSync,
  onLock,
  onRefresh,
  onVaultLocked,
}: VaultItemActionsProps) {
  const { push } = useNavigation();

  async function resolveDetail(): Promise<VaultItemDetail | null> {
    if (cachedDetail) {
      return cachedDetail;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: `Loading ${item.title}...` });
    try {
      const detail = await client.getItem(item.id);
      onCacheDetail(detail);
      await toast.hide();
      return detail;
    } catch (error) {
      if (error instanceof NordPassCliError && error.code === "VAULT_LOCKED") {
        await toast.hide();
        onVaultLocked();
        return null;
      }
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to load item";
      toast.message = error instanceof Error ? error.message : String(error);
      return null;
    }
  }

  async function actOnField(
    selector: (detail: VaultItemDetail) => VaultField | undefined,
    mode: "paste" | "copy",
    missingLabel: string,
  ): Promise<void> {
    const detail = await resolveDetail();
    if (!detail) {
      return;
    }
    const field = selector(detail);
    if (!field) {
      await showToast({ style: Toast.Style.Failure, title: `No ${missingLabel} in this item` });
      return;
    }
    if (mode === "paste") {
      await Clipboard.paste(field.value);
      await showHUD(`Pasted ${field.label}`);
    } else {
      await Clipboard.copy(field.value, { concealed: field.secret });
      await showHUD(`Copied ${field.label}`);
    }
  }

  async function openFieldsPicker(): Promise<void> {
    const detail = await resolveDetail();
    if (!detail) {
      return;
    }
    push(<VaultItemFieldsList item={detail} primaryAction={primaryAction} initialRevealSecrets={revealSecrets} />);
  }

  const secretLabel = cachedDetail
    ? (getPrimarySecretField(cachedDetail)?.label ?? "Value")
    : item.type === "card"
      ? "Card Number"
      : item.type === "note"
        ? "Note"
        : item.type === "api_credential"
          ? "Credential"
          : item.type === "ssh_key"
            ? "Private Key"
            : item.type === "password" || item.type === "server" || item.type === "database"
              ? "Password"
              : "Value";

  const pastePrimary = (
    <Action
      title={`Paste ${secretLabel} into Active App`}
      icon={Icon.TextCursor}
      onAction={() => actOnField(getPrimarySecretField, "paste", secretLabel.toLowerCase())}
    />
  );

  const copyPrimary = (
    <Action
      title={`Copy ${secretLabel}`}
      icon={Icon.Clipboard}
      onAction={() => actOnField(getPrimarySecretField, "copy", secretLabel.toLowerCase())}
    />
  );

  const hasTotp = cachedDetail ? Boolean(getTotpField(cachedDetail)) : false;
  const effectiveUrl = cachedDetail ? getUrlField(cachedDetail)?.value : item.url;
  const openableUrl = effectiveUrl && /^https?:\/\//i.test(effectiveUrl) ? effectiveUrl : undefined;

  return (
    <ActionPanel>
      <ActionPanel.Section title="Credentials">
        {primaryAction === "paste" ? (
          <>
            {pastePrimary}
            {copyPrimary}
          </>
        ) : (
          <>
            {copyPrimary}
            {pastePrimary}
          </>
        )}
        <Action
          title="Paste Username"
          icon={Icon.Person}
          shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
          onAction={() => actOnField(getUsernameField, "paste", "username")}
        />
        <Action
          title="Copy Username"
          icon={Icon.Clipboard}
          shortcut={{ modifiers: ["cmd"], key: "u" }}
          onAction={() => actOnField(getUsernameField, "copy", "username")}
        />
        {hasTotp && (
          <>
            <Action
              title="Paste TOTP Code"
              icon={Icon.Clock}
              shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
              onAction={() => actOnField(getTotpField, "paste", "TOTP code")}
            />
            <Action
              title="Copy TOTP Code"
              icon={Icon.Clipboard}
              shortcut={{ modifiers: ["cmd"], key: "t" }}
              onAction={() => actOnField(getTotpField, "copy", "TOTP code")}
            />
          </>
        )}
        {openableUrl && (
          <Action.OpenInBrowser
            title="Open URL in Browser"
            url={openableUrl}
            shortcut={Keyboard.Shortcut.Common.Open}
          />
        )}
        <Action
          title="Inspect & Paste/Copy Any Field"
          icon={Icon.List}
          shortcut={{ modifiers: ["cmd"], key: "i" }}
          onAction={openFieldsPicker}
        />
      </ActionPanel.Section>

      <ActionPanel.Section title="View">
        <Action
          title={isShowingDetail ? "Hide Details" : "Show Details"}
          icon={Icon.Sidebar}
          shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
          onAction={onToggleDetail}
        />
        <Action
          title={revealSecrets ? "Hide Secrets" : "Reveal Secrets"}
          icon={revealSecrets ? Icon.EyeDisabled : Icon.Eye}
          shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
          onAction={onToggleReveal}
        />
      </ActionPanel.Section>

      <ActionPanel.Section title="Vault">
        <Action
          title="Refresh Vault"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={onRefresh}
        />
        <Action
          title="Sync Vault"
          icon={Icon.Cloud}
          shortcut={{ modifiers: ["cmd", "opt"], key: "s" }}
          onAction={onSync}
        />
        <Action
          title="Lock Vault"
          icon={Icon.Lock}
          shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
          onAction={onLock}
        />
        <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
      </ActionPanel.Section>
    </ActionPanel>
  );
}
