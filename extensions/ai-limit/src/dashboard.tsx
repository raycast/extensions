import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { AccountForm } from "./components/AccountForm";
import { ManualOverrideForm } from "./components/ManualOverrideForm";
import { fetchAllProviders } from "./providers";
import {
  PROVIDER_META,
  type Account,
  type ExtensionPrefs,
  type ManualOverride,
  type ProviderId,
  type ProviderUsage,
} from "./types";
import {
  deleteAccount,
  deleteManualOverride,
  getAccounts,
  getManualOverrides,
  getWidgetAccounts,
  saveAccount,
  setWidgetAccount,
} from "./utils/cache";
import {
  formatCountdown,
  formatCurrency,
  formatPercent,
  formatProgressBar,
  formatProviderSummary,
  formatRelativeAge,
  formatWindowValue,
  getDisplayName,
  getQuotaColor,
  getShortDisplayName,
  getUsageKey,
} from "./utils/format";

function sourceLabel(source?: ProviderUsage["source"]): string {
  switch (source) {
    case "local-cli":
      return "Local CLI";
    case "local-app":
      return "Local App";
    case "api-key":
      return "API Key / Token";
    case "manual":
      return "Manual";
    default:
      return "Not Connected";
  }
}

function statusIcon(provider: ProviderUsage): { source: Icon; tintColor: Color } {
  if (provider.status === "ok" && provider.windows.length > 0) {
    return { source: Icon.CircleFilled, tintColor: getQuotaColor(provider.windows[0]) };
  }
  if (provider.status === "stale") {
    return { source: Icon.Clock, tintColor: Color.Orange };
  }
  if (provider.status === "error") {
    return { source: Icon.ExclamationMark, tintColor: Color.Red };
  }
  return { source: Icon.Circle, tintColor: Color.SecondaryText };
}

function buildDetailMarkdown(provider: ProviderUsage, showRemaining: boolean): string {
  const lines: string[] = [];
  lines.push(`# ${getDisplayName(provider)}`);
  if (provider.plan) {
    lines.push(`**Plan:** ${provider.plan}`);
  }
  lines.push("");

  if (provider.windows.length > 0) {
    for (const w of provider.windows) {
      lines.push(`### ${w.fullLabel}`);
      if (w.unit === "usd" && w.remaining !== undefined && w.limit !== undefined) {
        const pct = w.usedPercent ?? (w.limit > 0 ? ((w.used ?? 0) / w.limit) * 100 : 0);
        lines.push(`\`${formatProgressBar(100 - pct, 20)}\` **${formatCurrency(w.remaining)}** left`);
        lines.push(`- Used: ${formatCurrency(w.used ?? 0)} / ${formatCurrency(w.limit)} (${formatPercent(pct)})`);
      } else if (w.unit === "usd" && w.remaining !== undefined) {
        lines.push(`**${formatCurrency(w.remaining)}** remaining`);
      } else if (w.usedPercent !== undefined) {
        const displayPct = showRemaining ? (w.remainingPercent ?? 100 - w.usedPercent) : w.usedPercent;
        const label = showRemaining ? "remaining" : "used";
        lines.push(`\`${formatProgressBar(displayPct, 20)}\` **${formatPercent(displayPct)}** ${label}`);
        if (w.used !== undefined && w.limit !== undefined && w.unit === "requests") {
          lines.push(
            `- Requests: ${Math.round(w.used)} / ${Math.round(w.limit)} (${Math.round(w.remaining ?? 0)} left)`,
          );
        }
      } else if (w.unit === "usd" && w.used !== undefined) {
        lines.push(`- Spend: ${formatCurrency(w.used)}`);
      }
      const countdown = formatCountdown(w.resetsAt);
      if (countdown) {
        lines.push(`- Resets in: **${countdown}** (${new Date(w.resetsAt!).toLocaleString()})`);
      }
      lines.push("");
    }
  }

  if (provider.message) {
    lines.push(`> ${provider.message}`);
    lines.push("");
  }

  if (provider.status === "unconfigured") {
    lines.push(
      "Use **Set Manual Limit** (`Cmd+E` / `Ctrl+E`) or open **Extension Preferences** to connect this provider.",
    );
  }

  return lines.join("\n");
}

async function confirmRemoveAccount(account: Account, hasManualLimit: boolean): Promise<boolean> {
  const providerName = PROVIDER_META[account.providerId].name;
  return confirmAlert({
    title: `Remove ${providerName} account "${account.label}"?`,
    message: `Its saved token${hasManualLimit ? " and its manual limit" : ""} will be deleted from this device. This cannot be undone.`,
    primaryAction: { title: "Remove Account", style: Alert.ActionStyle.Destructive },
  });
}

export default function DashboardCommand() {
  const prefs = getPreferenceValues<ExtensionPrefs>();
  const showRemaining = prefs.showRemaining !== "used";

  const [providers, setProviders] = useState<ProviderUsage[]>([]);
  const [overrides, setOverrides] = useState<Record<string, ManualOverride>>({});
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [widgetAccounts, setWidgetAccounts] = useState<Partial<Record<ProviderId, string>>>({});
  const [isLoading, setIsLoading] = useState(true);

  const loadData = useCallback(async (forceRefresh: boolean) => {
    setIsLoading(true);
    try {
      const currentPrefs = getPreferenceValues<ExtensionPrefs>();
      const [data, manualMap, accountList, widgetMap] = await Promise.all([
        fetchAllProviders(currentPrefs, { forceRefresh }),
        getManualOverrides(),
        getAccounts(),
        getWidgetAccounts(),
      ]);
      setProviders(data);
      setOverrides(manualMap);
      setAccounts(accountList);
      setWidgetAccounts(widgetMap);
      if (forceRefresh) {
        const failed = data.filter((p) => p.status === "error" || p.status === "stale");
        const connected = data.filter((p) => p.status !== "unconfigured");
        if (connected.length > 0 && failed.length === connected.length) {
          await showToast({
            style: Toast.Style.Failure,
            title: "Refresh failed for all providers",
            message: failed.map((p) => getDisplayName(p)).join(", "),
          });
        } else if (failed.length > 0) {
          await showToast({
            style: Toast.Style.Failure,
            title: `Refresh failed for ${failed.length} of ${connected.length} providers`,
            message: failed.map((p) => getDisplayName(p)).join(", "),
          });
        } else {
          await showToast({ style: Toast.Style.Success, title: "Refreshed AI subscription limits" });
        }
      }
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Refresh failed",
        message: err instanceof Error ? err.message : "Could not load usage data.",
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const allSummary = providers.map((p) => formatProviderSummary(p, showRemaining)).join("\n");

  return (
    <List isLoading={isLoading} isShowingDetail searchBarPlaceholder="Filter AI subscriptions...">
      {providers.map((provider) => {
        const primary = provider.windows[0];
        const secondary = provider.windows[1];
        const usageKey = getUsageKey(provider);
        const account = accounts.find((a) => a.key === usageKey);
        const hasManual = Boolean(overrides[usageKey]);
        const isWidgetAccount = widgetAccounts[provider.id] === usageKey;

        const displayName = getDisplayName(provider);
        const fullTitle = provider.plan ? `${displayName} · ${provider.plan}` : displayName;
        const keywords = [
          provider.name,
          displayName,
          provider.plan,
          primary?.label,
          primary?.fullLabel,
          ...(provider.metadata?.map((m) => m.label) ?? []),
        ].filter((word): word is string => Boolean(word));

        const accessories: List.Item.Accessory[] = [];
        if (primary) {
          // The left column is narrow next to the detail pane: show the window name as a subtitle
          // and keep only a short value in the accessory so neither part gets truncated.
          const val = formatWindowValue(primary, showRemaining);
          const usedOnlyUsd = primary.unit === "usd" && primary.remaining === undefined && primary.used !== undefined;
          const tagValue = usedOnlyUsd ? formatCurrency(primary.used!) : val;
          const tooltipSuffix =
            primary.unit === "usd" ? (usedOnlyUsd ? "" : " remaining") : showRemaining ? " left" : " used";
          accessories.push({
            tag: {
              value: tagValue,
              color: getQuotaColor(primary),
            },
            tooltip: `${primary.fullLabel}: ${val}${tooltipSuffix}`,
          });
        } else if (provider.status === "unconfigured") {
          accessories.push({ text: "Not set" });
        } else if (provider.status === "error") {
          accessories.push({ tag: { value: "Error", color: Color.Red } });
        }

        const countdown = primary ? formatCountdown(primary.resetsAt) : undefined;

        return (
          <List.Item
            key={usageKey}
            id={usageKey}
            title={{ value: getShortDisplayName(provider), tooltip: fullTitle }}
            subtitle={primary ? { value: primary.label, tooltip: primary.fullLabel } : undefined}
            keywords={keywords}
            icon={statusIcon(provider)}
            accessories={accessories}
            detail={
              <List.Item.Detail
                markdown={buildDetailMarkdown(provider, showRemaining)}
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label
                      title="Status"
                      text={provider.isStale ? "Stale (Cached)" : provider.status.toUpperCase()}
                    />
                    <List.Item.Detail.Metadata.Label title="Source" text={sourceLabel(provider.source)} />
                    {provider.plan ? <List.Item.Detail.Metadata.Label title="Plan" text={provider.plan} /> : null}
                    {countdown ? <List.Item.Detail.Metadata.Label title="Next Reset" text={`in ${countdown}`} /> : null}
                    {secondary ? (
                      <List.Item.Detail.Metadata.Label
                        title={secondary.label}
                        text={`${formatWindowValue(secondary, showRemaining)}${secondary.unit === "usd" ? "" : showRemaining ? " left" : " used"}`}
                      />
                    ) : null}
                    {provider.metadata?.map((m) => (
                      <List.Item.Detail.Metadata.Label key={m.label} title={m.label} text={m.value} />
                    ))}
                    <List.Item.Detail.Metadata.Separator />
                    <List.Item.Detail.Metadata.Label title="Updated" text={formatRelativeAge(provider.updatedAt)} />
                    <List.Item.Detail.Metadata.Link
                      title="Usage Page"
                      target={provider.usageUrl}
                      text={new URL(provider.usageUrl).hostname}
                    />
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <ActionPanel.Section title="Actions">
                  <Action
                    title="Force Refresh All"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={() => void loadData(true)}
                  />
                  <Action.OpenInBrowser title={`Open ${provider.shortName} Usage Page`} url={provider.usageUrl} />
                  {widgetAccounts[provider.id] ? (
                    <Action
                      title={`Show All ${provider.shortName} Accounts in Widgets`}
                      icon={Icon.Eye}
                      onAction={async () => {
                        await setWidgetAccount(provider.id, undefined);
                        await loadData(false);
                      }}
                    />
                  ) : null}
                  {!isWidgetAccount && (account || accounts.some((a) => a.providerId === provider.id)) ? (
                    <Action
                      title="Show Only This Account in Widgets"
                      icon={Icon.Switch}
                      onAction={async () => {
                        await setWidgetAccount(provider.id, usageKey);
                        await showToast({
                          style: Toast.Style.Success,
                          title: `Widgets now show ${getDisplayName(provider)}`,
                        });
                        await loadData(false);
                      }}
                    />
                  ) : null}
                  <Action.CopyToClipboard
                    title="Copy Provider Summary"
                    content={formatProviderSummary(provider, showRemaining)}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                  <Action.CopyToClipboard title="Copy All Summaries" content={allSummary} />
                </ActionPanel.Section>
                <ActionPanel.Section title="Accounts">
                  <Action.Push
                    title={`Add ${provider.shortName} Account`}
                    icon={Icon.AddPerson}
                    shortcut={Keyboard.Shortcut.Common.New}
                    target={<AccountForm providerId={provider.id} onSaved={() => loadData(false)} />}
                  />
                  {account ? (
                    <>
                      <Action.Push
                        title="Edit Account"
                        icon={Icon.Person}
                        target={<AccountForm existing={account} onSaved={() => loadData(true)} />}
                      />
                      <Action
                        title="Disable Account"
                        icon={Icon.EyeDisabled}
                        onAction={async () => {
                          await saveAccount({ ...account, enabled: false });
                          await loadData(false);
                        }}
                      />
                      <Action
                        title="Remove Account"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        onAction={async () => {
                          if (!(await confirmRemoveAccount(account, Boolean(overrides[account.key])))) return;
                          await deleteAccount(account.key);
                          await showToast({ style: Toast.Style.Success, title: `Removed ${account.label}` });
                          await loadData(false);
                        }}
                      />
                    </>
                  ) : null}
                </ActionPanel.Section>
                <ActionPanel.Section title="Configuration">
                  <Action.Push
                    title={hasManual ? "Edit Manual Limit" : "Set Manual Limit"}
                    icon={Icon.Pencil}
                    shortcut={Keyboard.Shortcut.Common.Edit}
                    target={
                      <ManualOverrideForm
                        providerId={provider.id}
                        accountKey={usageKey}
                        accountLabel={provider.accountLabel}
                        existing={overrides[usageKey]}
                        onSaved={() => loadData(false)}
                      />
                    }
                  />
                  {hasManual ? (
                    <Action
                      title="Clear Manual Override"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      onAction={async () => {
                        const confirmed = await confirmAlert({
                          title: `Clear manual limit for ${getDisplayName(provider)}?`,
                          message:
                            "The manual quota values you entered will be deleted and automatic polling will resume.",
                          primaryAction: { title: "Clear Manual Limit", style: Alert.ActionStyle.Destructive },
                        });
                        if (!confirmed) return;
                        await deleteManualOverride(usageKey);
                        await showToast({
                          style: Toast.Style.Success,
                          title: `Cleared manual limit for ${provider.shortName}`,
                        });
                        await loadData(true);
                      }}
                    />
                  ) : null}
                  <Action
                    title="Open Extension Preferences"
                    icon={Icon.Gear}
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "," },
                      Windows: { modifiers: ["ctrl", "shift"], key: "," },
                    }}
                    onAction={openExtensionPreferences}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
      {accounts.some((a) => a.enabled === false) ? (
        <List.Section title="Disabled Accounts">
          {accounts
            .filter((a) => a.enabled === false)
            .map((a) => (
              <List.Item
                key={a.key}
                id={a.key}
                title={`${PROVIDER_META[a.providerId].shortName} ${a.label}`}
                icon={{ source: Icon.EyeDisabled, tintColor: Color.SecondaryText }}
                accessories={[{ text: "Disabled" }]}
                detail={<List.Item.Detail markdown={`# ${a.label}\n\nThis account is disabled and is not polled.`} />}
                actions={
                  <ActionPanel>
                    <Action
                      title="Enable Account"
                      icon={Icon.Eye}
                      onAction={async () => {
                        await saveAccount({ ...a, enabled: true });
                        await loadData(false);
                      }}
                    />
                    <Action.Push
                      title="Edit Account"
                      icon={Icon.Person}
                      target={<AccountForm existing={a} onSaved={() => loadData(false)} />}
                    />
                    <Action
                      title="Remove Account"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      onAction={async () => {
                        if (!(await confirmRemoveAccount(a, Boolean(overrides[a.key])))) return;
                        await deleteAccount(a.key);
                        await showToast({ style: Toast.Style.Success, title: `Removed ${a.label}` });
                        await loadData(false);
                      }}
                    />
                  </ActionPanel>
                }
              />
            ))}
        </List.Section>
      ) : null}
    </List>
  );
}
