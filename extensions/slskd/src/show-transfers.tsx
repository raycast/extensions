import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  Toast,
  confirmAlert,
  showToast,
} from "@raycast/api";
import { getProgressIcon, useCachedPromise, useCachedState } from "@raycast/utils";
import { useEffect, useMemo } from "react";
import {
  TransferKind,
  cancelTransfer,
  clearCompletedTransfers,
  enqueueDownloads,
  getTransfers,
  showError,
  webUiUrl,
} from "./api/client";
import type { Transfer } from "./api/types";
import { ErrorView } from "./components/error-view";
import { basename, dirname, formatBytes, formatSeconds, formatSpeed, parseTimeSpan } from "./lib/format";
import { CATEGORY_ORDER, TransferCategory, categorize, flattenTransfers, stateLabel } from "./lib/transfers";

const POLL_INTERVAL_MS = 2000;

export interface TransfersLaunchContext {
  kind?: TransferKind;
}

export default function Command(props: LaunchProps<{ launchContext?: TransfersLaunchContext }>) {
  const [kind, setKind] = useCachedState<TransferKind>("transfers-kind", "downloads");

  useEffect(() => {
    const requested = props.launchContext?.kind;
    if (requested) setKind(requested);
  }, [props.launchContext?.kind]);

  const { data, isLoading, error, revalidate } = useCachedPromise(getTransfers, [kind], {
    keepPreviousData: false,
    onError: (err) => showError(err, "Couldn't load transfers"),
  });

  const transfers = useMemo(() => flattenTransfers(data), [data]);
  const hasPending = transfers.some(
    (transfer) => categorize(transfer) === "active" || categorize(transfer) === "queued",
  );

  // Refresh while something is moving; stop when the command closes or slskd errors.
  useEffect(() => {
    if (!hasPending || error) return;
    const timer = setInterval(revalidate, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [hasPending, error, revalidate]);

  const grouped = useMemo(() => {
    const groups = new Map<TransferCategory, Transfer[]>();
    for (const transfer of transfers) {
      const category = categorize(transfer);
      groups.set(category, [...(groups.get(category) ?? []), transfer]);
    }
    return groups;
  }, [transfers]);

  const noun = kind === "downloads" ? "Downloads" : "Uploads";

  const clearCompleted = async () => {
    const confirmed = await confirmAlert({
      title: `Clear Completed ${noun}?`,
      message: "Removes every finished, failed, and canceled transfer from the list. Files on disk are not touched.",
      primaryAction: { title: "Clear", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    const toast = await showToast({ style: Toast.Style.Animated, title: `Clearing completed ${noun.toLowerCase()}` });
    try {
      await clearCompletedTransfers(kind);
      toast.style = Toast.Style.Success;
      toast.title = `Cleared completed ${noun.toLowerCase()}`;
      revalidate();
    } catch (err) {
      toast.hide();
      await showError(err, "Couldn't clear transfers");
    }
  };

  return (
    <List
      isLoading={isLoading && !data}
      searchBarPlaceholder={`Filter ${noun.toLowerCase()} by file or user`}
      searchBarAccessory={
        <List.Dropdown tooltip="Direction" value={kind} onChange={(value) => setKind(value as TransferKind)}>
          <List.Dropdown.Item title="Downloads" value="downloads" icon={Icon.ArrowDown} />
          <List.Dropdown.Item title="Uploads" value="uploads" icon={Icon.ArrowUp} />
        </List.Dropdown>
      }
    >
      {error && !data ? (
        <ErrorView title="Couldn't Load Transfers" error={error} onRetry={revalidate} />
      ) : (
        data && (
          <List.EmptyView
            icon={kind === "downloads" ? Icon.ArrowDownCircle : Icon.ArrowUpCircle}
            title={`No ${noun}`}
            description={
              kind === "downloads" ? "Search Soulseek to queue something." : "Nobody is downloading from you right now."
            }
            actions={
              <ActionPanel>
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
              </ActionPanel>
            }
          />
        )
      )}
      {CATEGORY_ORDER.map(({ id, title }) => {
        const items = grouped.get(id) ?? [];
        if (items.length === 0) return null;
        return (
          <List.Section key={id} title={title} subtitle={String(items.length)}>
            {items.map((transfer) => (
              <TransferItem
                key={transfer.id}
                transfer={transfer}
                kind={kind}
                onChange={revalidate}
                onClearCompleted={clearCompleted}
              />
            ))}
          </List.Section>
        );
      })}
    </List>
  );
}

function TransferItem(props: {
  transfer: Transfer;
  kind: TransferKind;
  onChange: () => void;
  onClearCompleted: () => void;
}) {
  const { transfer, kind, onChange, onClearCompleted } = props;
  const category = categorize(transfer);
  const folder = basename(dirname(transfer.filename));

  const cancel = async (remove: boolean) => {
    if (remove) {
      const confirmed = await confirmAlert({
        title: "Remove from List?",
        message: `Removes ${basename(transfer.filename)} from slskd's transfer list. The file on disk is not touched.`,
        primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
      });
      if (!confirmed) return;
    }
    const verb = remove ? "Removing" : "Canceling";
    const toast = await showToast({ style: Toast.Style.Animated, title: `${verb} ${basename(transfer.filename)}` });
    try {
      await cancelTransfer(kind, transfer.username, transfer.id, remove);
      toast.style = Toast.Style.Success;
      toast.title = remove ? "Removed from list" : "Transfer canceled";
      onChange();
    } catch (err) {
      toast.hide();
      await showError(err, remove ? "Couldn't remove transfer" : "Couldn't cancel transfer");
    }
  };

  const retry = async () => {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Retrying ${basename(transfer.filename)}` });
    try {
      const outcome = await enqueueDownloads(transfer.username, [{ filename: transfer.filename, size: transfer.size }]);
      if (outcome.failures.length > 0) {
        toast.style = Toast.Style.Failure;
        toast.title = "Couldn't queue download";
        toast.message = outcome.failures[0].message;
      } else {
        toast.style = Toast.Style.Success;
        toast.title = "Download queued again";
      }
      onChange();
    } catch (err) {
      toast.hide();
      await showError(err, "Couldn't retry download");
    }
  };

  const openInSlskd = <Action.OpenInBrowser key="open" title="Open Web Interface" url={webUiUrl(`/${kind}`)} />;
  const retryAction =
    kind === "downloads" && category === "failed" ? (
      <Action key="retry" title="Retry Download" icon={Icon.ArrowClockwise} onAction={retry} />
    ) : null;

  return (
    <List.Item
      title={basename(transfer.filename)}
      subtitle={folder ? `${transfer.username} · ${folder}` : transfer.username}
      keywords={[transfer.username, folder].filter(Boolean)}
      icon={itemIcon(transfer, category)}
      accessories={accessories(transfer, category)}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            {retryAction}
            {openInSlskd}
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action.CopyToClipboard
              title="Copy File Path"
              content={transfer.filename}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            <Action.CopyToClipboard
              title="Copy Username"
              content={transfer.username}
              shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
            />
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={onChange}
            />
          </ActionPanel.Section>
          {/* Mutating actions come last so the secondary action (⌘↵) never cancels or removes anything. */}
          <ActionPanel.Section>
            {category === "active" || category === "queued" ? (
              <Action
                title="Cancel Transfer"
                icon={Icon.XMarkCircle}
                style={Action.Style.Destructive}
                shortcut={{ modifiers: ["ctrl"], key: "x" }}
                onAction={() => cancel(false)}
              />
            ) : (
              <Action
                title="Remove from List"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={{ modifiers: ["ctrl"], key: "x" }}
                onAction={() => cancel(true)}
              />
            )}
            <Action
              title="Clear Completed Transfers"
              icon={Icon.Eraser}
              style={Action.Style.Destructive}
              shortcut={{ modifiers: ["ctrl", "shift"], key: "x" }}
              onAction={onClearCompleted}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function itemIcon(transfer: Transfer, category: TransferCategory) {
  switch (category) {
    case "active":
      return { value: getProgressIcon((transfer.percentComplete ?? 0) / 100, Color.Blue), tooltip: "In progress" };
    case "queued":
      return { value: { source: Icon.Clock, tintColor: Color.SecondaryText }, tooltip: stateLabel(transfer.state) };
    case "failed":
      return { value: { source: Icon.XMarkCircle, tintColor: Color.Red }, tooltip: stateLabel(transfer.state) };
    case "succeeded":
      return { value: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: "Succeeded" };
  }
}

function accessories(transfer: Transfer, category: TransferCategory): List.Item.Accessory[] {
  const size = { text: formatBytes(transfer.size), tooltip: "Size" };
  switch (category) {
    case "active": {
      const remaining = parseTimeSpan(transfer.remainingTime);
      return [
        { text: `${Math.floor(transfer.percentComplete ?? 0)}%`, tooltip: "Progress" },
        { text: formatSpeed(transfer.averageSpeed ?? 0), tooltip: "Speed" },
        ...(remaining !== undefined ? [{ text: formatSeconds(remaining), tooltip: "Time remaining" }] : []),
        size,
      ];
    }
    case "queued":
      return [
        transfer.placeInQueue
          ? { tag: `#${transfer.placeInQueue} in Queue`, tooltip: stateLabel(transfer.state) }
          : { tag: stateLabel(transfer.state) },
        size,
      ];
    case "failed":
      return [
        { tag: { value: stateLabel(transfer.state), color: Color.Red }, tooltip: transfer.exception ?? undefined },
        size,
      ];
    case "succeeded":
      return [size, ...(transfer.endedAt ? [{ date: new Date(transfer.endedAt), tooltip: "Finished" }] : [])];
  }
}
