import { Action, ActionPanel, getPreferenceValues, Icon, List, open, showToast, Toast } from "@raycast/api";
import { getFavicon, usePromise } from "@raycast/utils";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CopyMarkdownLinkAction, ListErrorView, RefreshAction, SendToLensAction } from "./components/list";
import { loadLensCache } from "./lib/cache";
import {
  DismissedLinks,
  type DismissalPreferences,
  resolveDismissalPreferences,
  resolveSendBackAction,
  splitSentLinks,
} from "./lib/dismissed";

export default function Command() {
  const preferences = getPreferenceValues<DismissalPreferences>();
  const { dismissOnOpen, dismissAfterSendBack } = resolveDismissalPreferences(preferences);
  const dismissals = useRef(new DismissedLinks()).current;

  const { data, isLoading, error, revalidate } = usePromise(loadLensCache);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [dismissedLoaded, setDismissedLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void dismissals.load().then((ids) => {
      if (!cancelled) {
        setDismissedIds(ids);
        setDismissedLoaded(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [dismissals]);

  const dismissLink = useCallback(
    async (id: string, toastTitle = "Link dismissed in Raycast") => {
      setDismissedIds(await dismissals.dismiss(id));

      await showToast({
        style: Toast.Style.Success,
        title: toastTitle,
        primaryAction: {
          title: "Undo",
          shortcut: { modifiers: ["cmd"], key: "z" },
          onAction: () => {
            void dismissals.undo(id).then(setDismissedIds);
          },
        },
      });
    },
    [dismissals],
  );

  const restoreDismissed = useCallback(async () => {
    setDismissedIds(await dismissals.restore());
    await showToast({
      style: Toast.Style.Success,
      title: "Restored dismissed links",
    });
  }, [dismissals]);

  const openLink = useCallback(
    async (id: string, url: string) => {
      await open(url);
      if (dismissOnOpen) {
        await dismissLink(id, "Opened and dismissed");
      }
    },
    [dismissLink, dismissOnOpen],
  );

  const { visible: visibleSent, hiddenCount } = useMemo(
    () => splitSentLinks(data?.sent ?? [], dismissedIds),
    [data, dismissedIds],
  );
  const restoreTitle = `Restore Dismissed Links (${hiddenCount})`;

  return (
    <List isLoading={isLoading || !dismissedLoaded} searchBarPlaceholder="Search links sent from iPhone...">
      {error ? (
        <ListErrorView
          title="Could not read sent links"
          description="Make sure Lens for Mac is installed with iCloud sync enabled and cache.json is readable."
          onRetry={revalidate}
        />
      ) : visibleSent.length === 0 && !isLoading && dismissedLoaded ? (
        <List.EmptyView
          icon={Icon.Tray}
          title="No waiting links"
          description={
            hiddenCount > 0
              ? `${hiddenCount} dismissed link${hiddenCount === 1 ? " is" : "s are"} hidden in Raycast.`
              : "Links sent from Lens on your iPhone or iPad will show up here."
          }
          actions={
            <ActionPanel>
              {hiddenCount > 0 && <Action title={restoreTitle} icon={Icon.Undo} onAction={restoreDismissed} />}
              <RefreshAction onRefresh={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        visibleSent.map((item) => {
          const sendBackAction = resolveSendBackAction(dismissAfterSendBack, item.id, dismissLink);
          return (
            <List.Item
              key={item.id}
              icon={getFavicon(item.url, { fallback: Icon.Link })}
              title={item.title}
              subtitle={item.url}
              accessories={[
                { text: item.fromDevice },
                ...(item.sentAt ? [{ date: item.sentAt, tooltip: "Sent at" }] : []),
              ]}
              keywords={[item.url, item.fromDevice]}
              actions={
                <ActionPanel>
                  <Action title="Open in Browser" icon={Icon.Globe} onAction={() => openLink(item.id, item.url)} />
                  <Action.CopyToClipboard
                    title="Copy URL"
                    content={item.url}
                    shortcut={{ modifiers: ["cmd"], key: "c" }}
                  />
                  <CopyMarkdownLinkAction title={item.title} url={item.url} />
                  <SendToLensAction
                    url={item.url}
                    title={item.title}
                    label="Send Back to Lens on iPhone"
                    showHud={sendBackAction.showHud}
                    onSent={sendBackAction.onSent}
                  />
                  <ActionPanel.Section>
                    <Action
                      title="Dismiss"
                      icon={Icon.Checkmark}
                      shortcut={{ modifiers: ["ctrl"], key: "x" }}
                      onAction={() => dismissLink(item.id)}
                    />
                    {hiddenCount > 0 && <Action title={restoreTitle} icon={Icon.Undo} onAction={restoreDismissed} />}
                  </ActionPanel.Section>
                  <ActionPanel.Section>
                    <RefreshAction onRefresh={revalidate} />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}
