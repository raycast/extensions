import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { refreshMenuBar, scanAndStoreUpdates } from "../utils/scan-all";
import { SOURCE_COLOR, SOURCE_ICON } from "../utils/source-style";
import { CheckUpdatesContext, updateId } from "../utils/sources";
import { getToolStatus } from "../utils/tool-status";
import { getStoredSync } from "../utils/update-store";
import {
  FRESH_MS,
  SCAN_BUDGET_MS,
  checkedLabel,
  emptyState,
  isFresh,
  missingTool,
  sameStored,
  sameUpdates,
  sourceTooltip,
  widgetRows,
  withinBudget,
} from "../utils/widget-model";

/** A visible card reads the shared list again this often, so a scan or an upgrade elsewhere shows up. */
const REREAD_MS = 60 * 1000;

function openAppUpdates(select?: string) {
  const context: CheckUpdatesContext | undefined = select ? { select } : undefined;
  return launchCommand({ name: "check-updates", type: LaunchType.UserInitiated, context });
}

/**
 * The apps with an update, from the list the menu bar and Check Updates share. The card shows that
 * list at once; when it is older than a quarter of an hour the widget scans every source again, as
 * the menu bar does, and keeps the stored list if the scan outlasts its budget. Upgrades stay in
 * Check Updates: a widget action dies after about 30 s, and a cask upgrade can take longer.
 */
export default function AppsToUpdate() {
  const [stored, setStored] = useState(getStoredSync);
  const [isLoading, setIsLoading] = useState(() => !isFresh(stored.checkedAt, Date.now()));
  const [tools] = useState(getToolStatus);
  const scanning = useRef(false);
  const live = useRef(true);
  const lastScan = useRef(0);

  /** One scan at a time: the card shows the stored list until it ends or outlasts its budget. */
  const scan = useCallback(() => {
    if (scanning.current) return;
    scanning.current = true;
    lastScan.current = Date.now();
    const before = getStoredSync();
    // a scan past the budget still saves its list, and the re-read below shows it
    const running = scanAndStoreUpdates()
      .then((scanned) => {
        // the menu bar would show the old count until its own hourly scan
        if (!sameUpdates(scanned.updates, before.updates)) refreshMenuBar();
        return scanned;
      })
      .finally(() => {
        scanning.current = false;
      });
    withinBudget(running, SCAN_BUDGET_MS)
      .then((scanned) => {
        if (scanned && live.current) setStored((current) => (sameStored(current, scanned) ? current : scanned));
      })
      .catch((error) => console.error("[Widget] Scan failed:", error))
      .finally(() => {
        if (live.current) setIsLoading(false);
      });
  }, []);

  useEffect(() => {
    live.current = true;
    if (isLoading) scan();
    // a card left open stays mounted: re-read the shared list, and scan again once it is a quarter of an hour old
    const timer = setInterval(() => {
      const next = getStoredSync();
      // keep the render when nothing changed: a new one would expire the action the user is about to pick
      setStored((current) => (sameStored(current, next) ? current : next));
      // an offline scan is not stamped, so try again at most once a quarter of an hour
      const now = Date.now();
      if (!isFresh(next.checkedAt, now) && now - lastScan.current >= FRESH_MS) scan();
    }, REREAD_MS);
    return () => {
      live.current = false;
      clearInterval(timer);
    };
  }, []);

  const checked = stored.checkedAt === undefined ? undefined : checkedLabel(stored.checkedAt, Date.now());
  const { rows, more } = widgetRows(stored.updates);
  const empty = emptyState(tools, checked);
  const missing = missingTool(tools);

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action title="Open App Updates" icon={Icon.ArrowUp} onAction={() => openAppUpdates()} />
          {missing === "brew" && <Action.OpenInBrowser title="Install Homebrew" url="https://brew.sh" />}
          {missing === "mas" && (
            <Action.CopyToClipboard title="Copy App Store CLI Install Command" content="brew install mas" />
          )}
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
      {rows.map((app) => {
        const id = updateId(app);
        return (
          <Widget.List.Item
            key={id}
            id={id}
            title={app.name}
            subtitle={`${app.currentVersion} → ${app.latestVersion}`}
            icon={app.appPath ? { fileIcon: app.appPath } : Icon.AppWindow}
            accessories={[
              {
                icon: { source: SOURCE_ICON[app.source], tintColor: SOURCE_COLOR[app.source] },
                tooltip: sourceTooltip(app.source, checked),
              },
            ]}
            actions={
              <ActionPanel>
                <Action title="Open in App Updates" icon={Icon.ArrowUp} onAction={() => openAppUpdates(id)} />
                {app.appPath && <Action.Open title="Open App" target={app.appPath} />}
                {app.source === "sparkle" && app.downloadUrl && (
                  <Action.OpenInBrowser title="Download Update" url={app.downloadUrl} />
                )}
              </ActionPanel>
            }
          />
        );
      })}
      {more > 0 && (
        <Widget.List.Item
          key="more"
          id="more"
          title={`${more} more`}
          subtitle="in App Updates"
          icon={Icon.Ellipsis}
          actions={
            <ActionPanel>
              <Action title="Open App Updates" icon={Icon.ArrowUp} onAction={() => openAppUpdates()} />
            </ActionPanel>
          }
        />
      )}
    </Widget.List>
  );
}
