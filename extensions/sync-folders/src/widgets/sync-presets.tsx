import { Action, ActionPanel, Alert, Color, Icon, LaunchType, Widget, confirmAlert, launchCommand } from "@raycast/api";
import { useEffect, useState } from "react";
import { MySyncFoldersContext } from "../types";
import { getSyncFolders, requestSync } from "../utils/sync-folders-storage";
import { getSyncHistory } from "../utils/sync-history";
import { PresetRow, WidgetRows, foldersTooltip, sameRows, syncPrompt, widgetRows } from "../utils/widget-model";

/** A visible card reads the presets and the history again this often, so a sync run elsewhere shows up. */
const REREAD_MS = 60 * 1000;

type Card = WidgetRows & { unreadable?: boolean };

const UNREADABLE: Card = { rows: [], more: 0, unreadable: true };

async function readCard(): Promise<Card> {
  const [presets, history] = await Promise.all([getSyncFolders(), getSyncHistory()]);
  return widgetRows(presets, history, Date.now());
}

function openCommand(name: string, context?: MySyncFoldersContext) {
  return launchCommand({ name, type: LaunchType.UserInitiated, context });
}

/**
 * Asks first, as the menu bar does, then has My Sync Folders run the preset: rsync can outlast the
 * 30 s a widget action has, and there the sync is recorded in the history and `last_sync` as usual.
 * The recorded request lets My Sync Folders start it without asking again, and only if the preset
 * is still what this row showed.
 */
async function syncNow(row: PresetRow) {
  const { title, message } = syncPrompt(row);
  const confirmed = await confirmAlert({
    title,
    message,
    icon: { source: Icon.Warning, tintColor: Color.Red },
    primaryAction: { title: "Sync", style: row.deletes ? Alert.ActionStyle.Destructive : Alert.ActionStyle.Default },
  });
  if (!confirmed) return;
  await requestSync(row.id, row.config);
  await openCommand("my-sync-folders", { select: row.id, sync: true });
}

/**
 * The sync presets with their last sync, those needing attention first: a failed last run, then
 * never synced, then the oldest. Everything is read from the LocalStorage the commands write; the
 * widget never runs rsync itself.
 */
export default function SyncPresets() {
  const [card, setCard] = useState<Card>();

  useEffect(() => {
    let live = true;
    const read = () =>
      readCard()
        .then((next) => {
          // keep the render when nothing changed: a new one would expire the action the user is about to pick
          if (live) setCard((current) => (current && sameRows(current, next) ? current : next));
        })
        .catch((error) => {
          console.error("[Widget] Could not read the presets:", error);
          // a later failed read keeps the card it has
          if (live) setCard((current) => current ?? UNREADABLE);
        });
    read();
    // a card left open stays mounted: read again, for a sync run elsewhere and for the relative times
    const timer = setInterval(read, REREAD_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);

  const rows = card?.rows ?? [];
  const more = card?.more ?? 0;
  const noPresets = card !== undefined && !card.unreadable && rows.length === 0;

  return (
    <Widget.List
      isLoading={card === undefined}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          {!noPresets && (
            <Action title="Open My Sync Folders" icon={Icon.List} onAction={() => openCommand("my-sync-folders")} />
          )}
          <Action title="Create Sync Folders" icon={Icon.Plus} onAction={() => openCommand("create-sync-folders")} />
          {!noPresets && (
            <Action title="Open Sync History" icon={Icon.Clock} onAction={() => openCommand("sync-history")} />
          )}
        </ActionPanel>
      }
    >
      {card?.unreadable ? (
        <Widget.EmptyState title="Couldn't read your presets" subtitle="Open My Sync Folders to check them" />
      ) : (
        <Widget.EmptyState title="No sync presets yet" subtitle="Create one to sync two folders in a click" />
      )}
      {rows.map((row) => {
        const run = row.lastRun;
        return (
          <Widget.List.Item
            key={row.id}
            id={row.id}
            title={row.name}
            subtitle={row.lastSync ?? { value: "Never", color: Color.Magenta }}
            icon={{
              value: {
                source: (row.icon && Icon[row.icon as keyof typeof Icon]) || Icon.Folder,
                tintColor: row.deletes ? Color.Orange : Color.Green,
              },
              tooltip: foldersTooltip(row),
            }}
            accessories={
              run && [
                {
                  icon: run.ok
                    ? { source: Icon.CheckCircle, tintColor: Color.Green }
                    : { source: Icon.XMarkCircle, tintColor: Color.Red },
                  tooltip: run.tooltip,
                },
              ]
            }
            actions={
              <ActionPanel>
                <Action
                  title="Sync Now"
                  icon={Icon.TwoArrowsClockwise}
                  style={row.deletes ? Action.Style.Destructive : Action.Style.Regular}
                  onAction={() => syncNow(row)}
                />
                <Action
                  title="Open in My Sync Folders"
                  icon={Icon.List}
                  onAction={() => openCommand("my-sync-folders", { select: row.id })}
                />
                {row.source && <Action.Open title="Open Source Folder" icon={Icon.Folder} target={row.source} />}
                {row.dest && <Action.Open title="Open Destination Folder" icon={Icon.Folder} target={row.dest} />}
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
          subtitle="in My Sync Folders"
          icon={Icon.Ellipsis}
          actions={
            <ActionPanel>
              <Action title="Open My Sync Folders" icon={Icon.List} onAction={() => openCommand("my-sync-folders")} />
            </ActionPanel>
          }
        />
      )}
    </Widget.List>
  );
}
