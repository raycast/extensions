import {
  Action,
  ActionPanel,
  Alert,
  Icon,
  List,
  Toast,
  confirmAlert,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { HistoryEntry, clearHistory, historyIsOff, loadHistory, removeFromHistory } from "./lib/history";
import { pingToString, speedToString } from "./lib/utils";

const summary = (e: HistoryEntry) =>
  `Download ${speedToString(e.download)}, upload ${speedToString(e.upload)}, ping ${pingToString(e.ping)} (${e.server}, ${e.isp})`;

export default function Command() {
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string>();

  const reload = async () => {
    setIsLoading(true);
    try {
      setEntries(await loadHistory());
      setLoadError(undefined);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Unknown error");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    reload();
  }, []);

  const remove = async (entry: HistoryEntry) => {
    const confirmed = await confirmAlert({
      title: "Remove This Test from History?",
      icon: Icon.Trash,
      message: `${summary(entry)}. This action cannot be undone.`,
      primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) {
      return;
    }
    await removeFromHistory(entry.id);
    await reload();
    await showToast({ style: Toast.Style.Success, title: "Removed from history" });
  };

  const clearAll = async () => {
    const confirmed = await confirmAlert({
      title: "Clear the History?",
      icon: Icon.Trash,
      message: "All saved speed tests will be deleted from this computer. This action cannot be undone.",
      primaryAction: { title: "Clear History", style: Alert.ActionStyle.Destructive },
    });
    if (confirmed) {
      await clearHistory();
      await reload();
      await showToast({ style: Toast.Style.Success, title: "History cleared" });
    }
  };

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search by server or provider">
      {loadError ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could Not Load History"
          description={loadError}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={reload} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : null}
      {entries.length === 0 && !isLoading && !loadError ? (
        <List.EmptyView
          icon={Icon.Clock}
          title="No Speed Tests Saved"
          description={
            historyIsOff()
              ? "History is turned off. Choose a History Size in the extension preferences."
              : "Run Test Internet Speed and the result will show up here."
          }
        />
      ) : null}
      {entries.map((entry) => (
        <List.Item
          key={entry.id}
          icon={Icon.Gauge}
          title={`↓ ${speedToString(entry.download)}   ↑ ${speedToString(entry.upload)}`}
          subtitle={entry.server}
          keywords={[entry.server, entry.isp]}
          accessories={[{ text: pingToString(entry.ping), icon: Icon.Clock }, { date: new Date(entry.date) }]}
          actions={
            <ActionPanel>
              {entry.url ? <Action.OpenInBrowser title="Open Result on Speedtest.net" url={entry.url} /> : null}
              <Action.CopyToClipboard title="Copy Summary" content={summary(entry)} />
              <Action
                title="Remove from History"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={() => remove(entry)}
              />
              <Action
                title="Clear History"
                icon={Icon.XMarkCircle}
                style={Action.Style.Destructive}
                onAction={clearAll}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
