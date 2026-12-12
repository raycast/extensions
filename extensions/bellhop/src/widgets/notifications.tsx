/** Configurable notification list. Visibility settings never change clearing scope. */
import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  open,
  Widget,
} from "@raycast/api";
import { identifierKey } from "../lib/identifiers.ts";
import { timeAgo } from "../lib/insights.ts";
import {
  layouts,
  scopes,
  sorts,
  type WidgetEdit,
  type WidgetSource,
} from "../lib/widget-settings.ts";
import {
  editWidget,
  resetWidget,
  showView,
  useWidgetData,
  type WidgetApp,
} from "../widget-support.ts";

/** An identifier-based action avoids targeting a different app when counts reorder the card. */
function appIcon(app: { path?: string }): { fileIcon: string } | Icon {
  return app.path ? { fileIcon: app.path } : Icon.AppWindow;
}

/**
 * Root Search’s live card. Its actions affect only widget state or explicitly open a
 * view or installed app.
 */
export default function Notifications(): React.JSX.Element {
  const prefs = getPreferenceValues<Preferences.Widgets.Notifications>();
  const { data, issue, isLoading, refresh } = useWidgetData(
    "list",
    prefs.refreshSeconds ?? "15",
  );
  const config = data?.config;
  const edit = (...edits: WidgetEdit[]): Promise<void> =>
    editWidget(edits, refresh);
  const pinned = data?.choices.filter((a) => a.pinned) ?? [];
  const hidden = data?.choices.filter((a) => a.hidden) ?? [];
  const available = data?.choices.filter((a) => !a.pinned && !a.hidden) ?? [];

  /**
   * Pin a sender in place. The aggregate view offers a dedicated action to reveal only
   * the chosen pins.
   */
  function pick(app: WidgetApp): Promise<void> {
    const pin: WidgetEdit = { kind: "pin", id: app.id };
    // A dedicated pin action on an aggregate card makes the selected apps
    // visible. It never reveals an unselected app in the process.
    if (config?.totalsOnly)
      return edit(pin, { kind: "scope", value: "pinned" });
    return edit(pin);
  }
  /** Build a searchable source menu using stable identifiers and no positional indexes. */
  function choiceMenu(
    title: string,
    icon: Icon,
    options: WidgetApp[],
    apply: (app: WidgetApp) => Promise<void>,
  ): React.JSX.Element | null {
    if (!options.length) return null;
    return (
      <ActionPanel.Submenu title={title} icon={icon}>
        {options.map((app) => (
          <Action
            key={identifierKey(app.id)}
            title={app.label}
            icon={appIcon(app)}
            onAction={() => apply(app)}
          />
        ))}
      </ActionPanel.Submenu>
    );
  }
  const actions = (
    <ActionPanel>
      <Action
        title={issue ? "Open Notification Diagnostics" : "Review Notifications"}
        icon={issue ? Icon.Gauge : Icon.Bell}
        onAction={() =>
          showView(
            issue ? "notification-diagnostics" : "clear-notifications-by-app",
          )
        }
      />
      {issue?.invalidFilter && (
        <Action
          title="Reset Widget Settings"
          style={Action.Style.Destructive}
          icon={Icon.ArrowCounterClockwise}
          onAction={() => resetWidget(refresh)}
        />
      )}
      {config && data && (
        <>
          {choiceMenu(
            config.totalsOnly ? "Pin and Show Only Pins…" : "Pin an App…",
            Icon.Pin,
            available,
            pick,
          )}
          {choiceMenu("Unpin an App…", Icon.PinDisabled, pinned, (app) =>
            edit({ kind: "unpin", id: app.id }),
          )}
          <ActionPanel.Submenu title="Filter by App…" icon={Icon.Eye}>
            {(Object.keys(scopes) as Array<keyof typeof scopes>).map(
              (value) => (
                <Action
                  key={value}
                  title={scopes[value]}
                  icon={
                    config.scope === value && !config.totalsOnly
                      ? Icon.Checkmark
                      : Icon.AppWindow
                  }
                  onAction={() => edit({ kind: "scope", value })}
                />
              ),
            )}
            {data.groups.map((group) => (
              <Action
                key={group.id}
                title={group.name}
                icon={
                  config.groupId === group.id ? Icon.Checkmark : Icon.Layers
                }
                onAction={() => edit({ kind: "group", id: group.id })}
              />
            ))}
          </ActionPanel.Submenu>
          <Action
            title={config.totalsOnly ? "Show App Names" : "Show Totals Only"}
            icon={config.totalsOnly ? Icon.Eye : Icon.EyeDisabled}
            onAction={() =>
              edit({ kind: "totalsOnly", value: !config.totalsOnly })
            }
          />
          <ActionPanel.Submenu title="Display Options…" icon={Icon.List}>
            {(Object.keys(layouts) as Array<keyof typeof layouts>).map(
              (value) => (
                <Action
                  key={value}
                  title={layouts[value]}
                  icon={config.layout === value ? Icon.Checkmark : Icon.List}
                  onAction={() => edit({ kind: "layout", value })}
                />
              ),
            )}
            <Action
              title={config.showQuiet ? "Hide Quiet Pins" : "Show Quiet Pins"}
              icon={Icon.Pin}
              onAction={() =>
                edit({ kind: "showQuiet", value: !config.showQuiet })
              }
            />
            <Action
              title={
                config.showAge ? "Hide Delivery Times" : "Show Delivery Times"
              }
              icon={Icon.Clock}
              onAction={() => edit({ kind: "showAge", value: !config.showAge })}
            />
          </ActionPanel.Submenu>
          <ActionPanel.Submenu title="Sort Apps…" icon={Icon.List}>
            {(Object.keys(sorts) as Array<keyof typeof sorts>).map((value) => (
              <Action
                key={value}
                title={sorts[value]}
                icon={config.sort === value ? Icon.Checkmark : Icon.AppWindow}
                onAction={() => edit({ kind: "sort", value })}
              />
            ))}
          </ActionPanel.Submenu>
          {choiceMenu("Move Pin to Top…", Icon.ArrowUp, pinned, (app) =>
            edit(
              { kind: "moveFirst", id: app.id },
              { kind: "sort", value: "manual" },
            ),
          )}
          {choiceMenu("Hide an App…", Icon.EyeDisabled, available, (app) =>
            edit({ kind: "hide", id: app.id }),
          )}
          {choiceMenu("Restore Hidden App…", Icon.Eye, hidden, (app) =>
            edit({ kind: "restore", id: app.id }),
          )}
          <Action
            title="Manage Notification Groups"
            icon={Icon.Layers}
            onAction={() => showView("notification-groups")}
          />
          <Action
            title="View Statistics"
            icon={Icon.BarChart}
            onAction={() => showView("notification-statistics")}
          />
        </>
      )}
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        onAction={() => refresh().then(() => undefined)}
      />
    </ActionPanel>
  );

  /**
   * Select the configured primary action. Unattributed sources have no target and cannot
   * be pinned.
   */
  function rowActions(row: WidgetSource): React.JSX.Element | undefined {
    if (!row.identifier) return undefined;
    const pin = (
      <Action
        key="pin"
        icon={row.pinned ? Icon.PinDisabled : Icon.Pin}
        title={row.pinned ? "Unpin This App" : "Pin This App"}
        onAction={() =>
          edit({ kind: row.pinned ? "unpin" : "pin", id: row.identifier })
        }
      />
    );
    const review = (
      <Action
        key="review"
        title="Review App Notifications"
        icon={Icon.Bell}
        onAction={() => showView("clear-notifications-by-app", row.identifier)}
      />
    );
    const path = row.path;
    const launch = path ? (
      <Action
        key="open"
        title="Open App"
        icon={Icon.AppWindow}
        onAction={() => open(path)}
      />
    ) : undefined;
    const order =
      prefs.itemAction === "pin"
        ? [pin, review, launch]
        : prefs.itemAction === "open" && launch
          ? [launch, review, pin]
          : [review, pin, launch];
    return (
      <ActionPanel>
        {order}
        <Action
          title="Hide from Widget"
          icon={Icon.EyeDisabled}
          onAction={() => edit({ kind: "hide", id: row.identifier })}
        />
      </ActionPanel>
    );
  }

  /**
   * Display counts and protection separately. An archive with no count uses an icon
   * instead of zero.
   */
  function item(row: WidgetSource): React.JSX.Element {
    const id = "source:" + identifierKey(row.identifier);
    const accessories: Widget.Accessory[] = [];
    if (row.pinned)
      accessories.push({
        icon: { source: Icon.Pin, tintColor: Color.Blue },
        tooltip: "Pinned in this widget",
      });
    if (row.protected)
      accessories.push({
        icon: { source: Icon.Lock, tintColor: Color.Green },
        tooltip: "Protected from general clears",
      });
    if (row.notifications || !row.hasDeliveredArchive)
      accessories.push({
        text: {
          value: String(row.notifications),
          color: row.notifications ? Color.PrimaryText : Color.SecondaryText,
        },
      });
    else
      accessories.push({
        icon: Icon.Bell,
        tooltip: "Archive count unavailable",
      });
    return (
      <Widget.List.Item
        key={id}
        id={id}
        title={row.label}
        icon={appIcon(row)}
        subtitle={
          config?.showAge && row.latest ? timeAgo(row.latest) : undefined
        }
        accessories={accessories}
        actions={rowActions(row)}
      />
    );
  }

  const totals = data?.totals;
  const empty =
    issue ??
    (data?.missingGroup
      ? { title: "Group unavailable", subtitle: "Choose a view in Actions" }
      : config?.scope === "pinned" && !config.pins.length
        ? { title: "No pinned apps", subtitle: "Pin an app in Actions" }
        : {
            title: "All caught up",
            subtitle:
              config?.scope === "pinned"
                ? "No waiting pins"
                : "No matching notifications",
          });
  return (
    <Widget.List
      isLoading={isLoading}
      layout={config?.layout ?? "rows"}
      actions={actions}
    >
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
      {data && !data.missingGroup && config?.totalsOnly && totals ? (
        <Widget.List.Item
          id="total"
          title={
            totals.waiting === "—"
              ? "Notifications waiting"
              : `${totals.waiting} waiting`
          }
          icon={Icon.Bell}
          subtitle={`${totals.apps} app${totals.apps === 1 ? "" : "s"}`}
          accessories={
            totals.kept === "0"
              ? []
              : [{ icon: Icon.Lock, text: totals.kept, tooltip: "Protected" }]
          }
        />
      ) : (
        data?.rows.slice(0, 12).map(item)
      )}
    </Widget.List>
  );
}
