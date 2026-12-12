import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Color,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  type LaunchProps,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import Groups from "./notification-groups.tsx";
import Statistics from "./notification-statistics.tsx";
import Diagnostics from "./notification-diagnostics.tsx";
import Peek from "./peek-notifications.ts";
import { AppSelection } from "./app-selection.tsx";
import { applicationName, installedApplications } from "./applications.ts";
import {
  runClearNotifications,
  type ClearConfirmation,
} from "./clear-notifications.ts";
import { openFullDiskAccessSettings, toastOptions } from "./feedback.ts";
import { useProtectionExpiry } from "./protection-expiry.ts";
import { useEffect, useState } from "react";
import type { Duration } from "./lib/rules.ts";
import { readKeepList, setKept, resetKeepList } from "./keep-list.ts";
import {
  listingProblem,
  listNotificationSources,
  type Summary,
} from "./lib/engine.ts";
import { identifierKey } from "./lib/identifiers.ts";

/**
 * One exact sender and its display state. A zero count with an archive is different from
 * an idle protected app.
 */
type Row = {
  identifier: string;
  title: string;
  appPath?: string;
  notifications: number;
  latest?: Date;
  hasDeliveredArchive: boolean;
  kept: boolean;
  until?: number;
};

const filters = {
  waiting: "All Apps",
  ready: "Ready to Clear",
  protected: "Protected",
  selected: "Selected",
  latest: "Newest First",
};
/** Controls the visible list only. Changing filters preserves the cross-filter selection. */
type Filter = keyof typeof filters;

/**
 * One coherent rendering of waiting apps and dormant protections, or a recovery screen
 * for unreadable rules.
 */
type ViewModel = {
  problem?: Summary;
  waiting: Row[];
  keptOnly: Row[];
  rulesError: boolean;
  nextExpiry?: number;
};

/**
 * Join store metadata, protection and installed apps by identifier. If rules fail to
 * load, withhold clear actions.
 */
async function load(): Promise<ViewModel> {
  // Rows are matched to installed apps by exact identifier only, so every
  // row stands for exactly the identifier that clearing or keeping it uses.
  const [listing, keepList, installed] = await Promise.all([
    listNotificationSources(),
    readKeepList().catch(() => null),
    installedApplications(),
  ]);
  if (!keepList)
    return {
      waiting: [],
      keptOnly: [],
      rulesError: true,
      problem: {
        outcome: "failed",
        title: "Cannot read protected apps",
        message:
          "Refresh to retry. Reset protection only to discard all saved rules.",
      },
    };
  const keptKeys = new Map(
    keepList.map((rule) => [identifierKey(rule.identifier), rule.until]),
  );

  const waiting = listing.sources.map((source): Row => {
    const application = installed.get(identifierKey(source.identifier));
    return {
      identifier: source.identifier,
      title: applicationName(installed, source.identifier),
      appPath: application?.path,
      notifications: source.notifications,
      latest: source.latest ? new Date(source.latest) : undefined,
      hasDeliveredArchive: source.hasDeliveredArchive,
      kept: keptKeys.has(identifierKey(source.identifier)),
      until: keptKeys.get(identifierKey(source.identifier)),
    };
  });

  const waitingKeys = new Set(
    waiting.map((row) => identifierKey(row.identifier)),
  );
  const keptOnly = keepList
    .filter(({ identifier }) => !waitingKeys.has(identifierKey(identifier)))
    .map(({ identifier, until }): Row => {
      const application = installed.get(identifierKey(identifier));
      return {
        identifier,
        title: application?.name ?? identifier,
        appPath: application?.path,
        notifications: 0,
        hasDeliveredArchive: false,
        kept: true,
        until,
      };
    });

  return {
    problem: listingProblem(listing),
    waiting,
    keptOnly,
    rulesError: false,
    nextExpiry: Math.min(...keepList.map((rule) => rule.until ?? Infinity)),
  };
}

/** A widget may suggest a search term, but never a mutation or a selection. */
export default function Command({
  launchContext,
}: Partial<LaunchProps> = {}): React.JSX.Element {
  const { data, isLoading, revalidate } = usePromise(load);
  const alwaysClear = getPreferenceValues<Preferences>().alwaysClear === true;

  const [selected, setSelected] = useState<string[]>([]);
  const [filter, setFilter] = useState<Filter>("waiting");
  const focus: unknown = launchContext?.focusIdentifier;
  const [search, setSearch] = useState(
    typeof focus === "string" && focus.length <= 256 ? focus : "",
  );
  const picked =
    data?.waiting.filter((row) => selected.includes(row.identifier)) ?? [];
  useEffect(() => {
    if (!data) return;
    setSelected((ids) => {
      const next = ids.filter((id) =>
        data.waiting.some((row) => row.identifier === id),
      );
      return next.length === ids.length ? ids : next;
    });
  }, [data]);
  useProtectionExpiry(data?.nextExpiry, revalidate);

  /**
   * Start progress only after authorization. A cancelled or failed
   * operation must leave the selection available for another review.
   */
  async function clear(
    title: string,
    confirmation: ClearConfirmation,
    only?: string[],
  ): Promise<void> {
    let toast: Toast | undefined;
    try {
      const result = await runClearNotifications({
        only,
        confirmation,
        onStart: async () => {
          toast = await showToast({ style: Toast.Style.Animated, title });
        },
      });
      if (result.outcome === "cancelled" || !toast) return;
      const options = toastOptions(result);
      toast.style = options.style ?? Toast.Style.Success;
      toast.title = options.title;
      toast.message = options.message;
      toast.primaryAction = options.primaryAction;
      if (options.style === Toast.Style.Success) {
        setSelected([]);
        if (filter === "selected") setFilter("waiting");
      }
    } catch (error) {
      await toast?.hide();
      await showFailureToast(error, { title: "Could not clear notifications" });
    }
    revalidate();
  }

  /**
   * Edit one explicit rule, then reload both the waiting list and the protected-only
   * rows.
   */
  async function protect(row: Row, duration: Duration): Promise<void> {
    try {
      await setKept(row.identifier, duration);
      await showToast({
        style: Toast.Style.Success,
        title:
          duration === "remove"
            ? `No longer keeping ${row.title}`
            : `Keeping ${row.title}`,
      });
    } catch (error) {
      await showFailureToast(error, {
        title: "Could not update protected apps",
      });
    }
    revalidate();
  }

  /**
   * Confirm the loss of every saved rule. Resetting protection has no effect on either
   * notification store.
   */
  async function resetRules(): Promise<void> {
    if (
      !(await confirmAlert({
        title: "Remove all app protection?",
        message:
          "This permanently discards all saved keep rules. No notifications will be cleared.",
        primaryAction: {
          title: "Reset Protection",
          style: Alert.ActionStyle.Destructive,
        },
      }))
    )
      return;
    try {
      await resetKeepList();
      revalidate();
    } catch (error) {
      await showFailureToast(error, { title: "Could not reset protection" });
    }
  }

  /**
   * Pass exactly the selection, including any protected or filtered-out apps.
   * The review text and the clear use the same snapshot in either prompt mode.
   */
  async function clearPicked(): Promise<void> {
    if (!picked.length) return;
    const message = picked
      .map((row) => row.title + (row.kept ? " (kept)" : ""))
      .join(", ");
    await clear(
      "Clearing selected apps…",
      {
        title: `Clear notifications from ${picked.length} selected apps?`,
        message:
          message + ". This overrides protection for the selected apps once.",
        action: "Clear Selected",
      },
      picked.map((row) => row.identifier),
    );
  }

  const available = [...(data?.waiting ?? []), ...(data?.keptOnly ?? [])]
    .map((row) => row.identifier)
    .filter(Boolean);
  const selectedIds = picked.map((row) => row.identifier);
  const peekAction = (
    <Action title="Peek at Notifications" icon={Icon.Eye} onAction={Peek} />
  );
  // Raycast binds ⌘Return to the second action. It must remain read-only
  // when Always Clear is enabled, including on quiet rows and empty views.
  const inspectAction = picked.length ? (
    <Action
      title="Review Selected Apps"
      icon={Icon.Eye}
      onAction={() => {
        setSearch("");
        setFilter("selected");
      }}
    />
  ) : (
    peekAction
  );
  const selectionActions = picked.length > 0 && (
    <ActionPanel.Section title="Selected Apps">
      <Action
        title={`Clear Selected Apps (${picked.length})`}
        style={Action.Style.Destructive}
        icon={Icon.Trash}
        shortcut={{ modifiers: ["cmd", "shift"], key: "return" }}
        onAction={clearPicked}
      />
      <Action.Push
        title="Save Selection as Group"
        icon={Icon.Layers}
        target={
          <AppSelection
            mode="group"
            selected={selectedIds}
            available={available}
          />
        }
        onPop={revalidate}
      />
      <Action.Push
        title="Protect Selected Apps"
        icon={Icon.Shield}
        target={
          <AppSelection
            mode="protection"
            selected={selectedIds}
            available={available}
          />
        }
        onPop={revalidate}
      />
      <Action
        title="Deselect All"
        icon={Icon.XMarkCircle}
        onAction={() => {
          setSelected([]);
          if (filter === "selected") setFilter("waiting");
        }}
      />
    </ActionPanel.Section>
  );
  const protectOther = (
    <Action.Push
      title="Protect Apps…"
      icon={Icon.Shield}
      target={<AppSelection mode="protection" available={available} />}
      onPop={revalidate}
    />
  );
  const refreshAction = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );
  const tools = (
    <ActionPanel.Submenu title="Notification Tools…" icon={Icon.Layers}>
      {picked.length > 0 && peekAction}
      <Action.Push
        title="Notification Groups"
        icon={Icon.Layers}
        target={<Groups />}
        onPop={revalidate}
      />
      <Action.Push
        title="Notification Statistics"
        icon={Icon.BarChart}
        target={<Statistics />}
      />
      <Action.Push
        title="Notification Diagnostics"
        icon={Icon.Gauge}
        target={<Diagnostics />}
      />
      <Action
        title="Clear Confirmation Settings"
        icon={Icon.Gear}
        onAction={openExtensionPreferences}
      />
    </ActionPanel.Submenu>
  );
  /**
   * Describe the full scope for the default confirmation. A search or
   * selection never limits Clear All, regardless of the prompt preference.
   */
  async function clearAll(): Promise<void> {
    const narrowed =
      search.trim() !== "" ||
      picked.length > 0 ||
      (filter !== "waiting" && filter !== "latest");
    await clear("Clearing notifications…", {
      title: "Clear every unprotected app?",
      message: narrowed
        ? "This includes apps hidden by the current search, filter or selection."
        : "Protected apps keep their notifications.",
      action: "Clear All",
    });
  }

  // Never the primary action: Return must not clear every app by accident.
  const clearAllAction = (
    <Action
      title="Clear All Notifications"
      style={Action.Style.Destructive}
      icon={Icon.BellDisabled}
      shortcut={Keyboard.Shortcut.Common.RemoveAll}
      onAction={clearAll}
    />
  );

  /** Actions for a row that stands for one app. */
  function appActions(row: Row): React.JSX.Element {
    return (
      <ActionPanel>
        <ActionPanel.Section>
          {row.notifications > 0 || row.hasDeliveredArchive ? (
            <Action
              title="Clear Notifications"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              onAction={() =>
                clear(
                  `Clearing ${row.title}…`,
                  {
                    title: `Clear notifications from ${row.title}?`,
                    message: row.kept
                      ? "This overrides protection for this clear only. The app stays protected."
                      : "Only notifications from this app will be dismissed.",
                    action: "Clear Notifications",
                  },
                  [row.identifier],
                )
              }
            />
          ) : (
            refreshAction
          )}
          {inspectAction}
          {(row.notifications > 0 || row.hasDeliveredArchive) && (
            <Action
              title={
                selected.includes(row.identifier)
                  ? "Deselect App"
                  : "Select App"
              }
              icon={Icon.CheckCircle}
              shortcut={Keyboard.Shortcut.Common.Save}
              onAction={() =>
                setSelected((ids) =>
                  ids.includes(row.identifier)
                    ? ids.filter((id) => id !== row.identifier)
                    : [...ids, row.identifier],
                )
              }
            />
          )}
        </ActionPanel.Section>
        {selectionActions}
        <ActionPanel.Section title="Protection">
          <Action
            title={row.kept ? "Stop Keeping This App" : "Always Keep This App"}
            style={row.kept ? Action.Style.Destructive : undefined}
            icon={row.kept ? Icon.PinDisabled : Icon.Pin}
            shortcut={Keyboard.Shortcut.Common.Pin}
            onAction={() => protect(row, row.kept ? "remove" : "always")}
          />
          {row.until && (
            <Action
              title="Always Keep This App"
              icon={Icon.Pin}
              onAction={() => protect(row, "always")}
            />
          )}
          {(!row.kept || row.until !== undefined) && (
            <>
              <Action
                title="Keep for One Hour"
                icon={Icon.Clock}
                onAction={() => protect(row, "hour")}
              />
              <Action
                title="Keep Until Tomorrow"
                icon={Icon.Calendar}
                onAction={() => protect(row, "tomorrow")}
              />
            </>
          )}
          {protectOther}
        </ActionPanel.Section>
        <ActionPanel.Section>
          {tools}
          {clearAllAction}
          {(row.notifications > 0 || row.hasDeliveredArchive) && refreshAction}
          <Action.CopyToClipboard
            title="Copy Identifier"
            content={row.identifier}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        </ActionPanel.Section>
      </ActionPanel>
    );
  }

  /** Actions where there is no single app to act on: Return only refreshes. */
  function generalActions(problem?: Summary): React.JSX.Element {
    return (
      <ActionPanel>
        {problem?.outcome === "permission" && (
          <Action
            title="Open Privacy Settings"
            icon={Icon.Gear}
            onAction={openFullDiskAccessSettings}
          />
        )}
        {refreshAction}
        {inspectAction}
        {selectionActions}
        {!data?.rulesError && protectOther}
        {tools}
        {filter !== "waiting" && (
          <Action
            title="Show All Apps"
            icon={Icon.Layers}
            onAction={() => setFilter("waiting")}
          />
        )}
        {data?.rulesError ? (
          <Action
            title="Reset App Protection"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            onAction={resetRules}
          />
        ) : (
          clearAllAction
        )}
      </ActionPanel>
    );
  }

  /**
   * Build accessories from the app state. An unattributed sender cannot be targeted
   * individually.
   */
  function item(row: Row): React.JSX.Element {
    const accessories: List.Item.Accessory[] = [];
    if (selected.includes(row.identifier))
      accessories.push({
        icon: { source: Icon.CheckCircle, tintColor: Color.Blue },
        tooltip: "Selected",
      });
    if (row.kept)
      accessories.push({
        tag: {
          value: row.until
            ? `Until ${new Date(row.until).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
            : "Kept",
          color: Color.Green,
        },
        tooltip: row.until
          ? new Date(row.until).toLocaleString()
          : "Always protected",
      });
    if (row.latest)
      accessories.push({
        date: row.latest,
        tooltip: `Latest: ${row.latest.toLocaleString()}`,
      });
    if (row.notifications > 0) {
      accessories.push({ text: String(row.notifications), icon: Icon.Bell });
    } else if (row.hasDeliveredArchive) {
      accessories.push({
        icon: Icon.Bell,
        tooltip: "Has delivered notifications",
      });
    }

    return (
      <List.Item
        key={row.identifier || "unknown-source"}
        icon={row.appPath ? { fileIcon: row.appPath } : Icon.AppWindow}
        title={row.title}
        keywords={[row.identifier]}
        accessories={accessories}
        actions={row.identifier === "" ? generalActions() : appActions(row)}
      />
    );
  }

  const problem = data?.problem;
  const all = data?.waiting ?? [];
  const visible = all.filter((row) =>
    filter === "ready"
      ? !row.kept
      : filter === "protected"
        ? row.kept
        : filter === "selected"
          ? selected.includes(row.identifier)
          : true,
  );
  if (filter === "latest")
    visible.sort(
      (a, b) => (b.latest?.getTime() ?? 0) - (a.latest?.getTime() ?? 0),
    );
  const keptOnly =
    filter === "protected" || filter === "waiting"
      ? (data?.keptOnly ?? [])
      : [];
  const hasRows = visible.length > 0 || keptOnly.length > 0;
  const count = visible.reduce((sum, r) => sum + r.notifications, 0);
  const noMatch = filter !== "waiting" && filter !== "latest";
  const emptyTitle =
    filter === "selected"
      ? "No apps selected"
      : filter === "protected"
        ? "No protected apps"
        : filter === "ready"
          ? "No unprotected notifications"
          : "No Notifications";
  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter apps by name or identifier"
      searchText={search}
      onSearchTextChange={setSearch}
      filtering
      searchBarAccessory={
        <List.Dropdown
          tooltip="Notification filter"
          value={filter}
          onChange={(v) => {
            if (Object.hasOwn(filters, v)) setFilter(v as Filter);
          }}
        >
          {Object.entries(filters).map(([value, title]) => (
            <List.Dropdown.Item key={value} value={value} title={title} />
          ))}
        </List.Dropdown>
      }
    >
      {/* Only when there is truly nothing to list. With rows present, a
          filter that matches none shows Raycast's own "no results" view. */}
      {!isLoading && !hasRows && (
        <List.EmptyView
          icon={
            problem
              ? problem.outcome === "permission"
                ? Icon.Lock
                : Icon.Warning
              : Icon.CheckCircle
          }
          title={problem?.title ?? emptyTitle}
          description={
            problem?.message ??
            (filter === "selected"
              ? "Use ⌘S on a waiting app to select it."
              : noMatch
                ? "Choose All Apps or change the filter."
                : "Nothing is waiting in Notification Center.")
          }
          actions={generalActions(problem)}
        />
      )}
      {hasRows && problem && (
        <List.Section title="Problem">
          <List.Item
            key="problem"
            icon={{ source: Icon.Warning, tintColor: Color.Red }}
            title={problem.title}
            subtitle={problem.message}
            actions={generalActions(problem)}
          />
        </List.Section>
      )}
      <List.Section
        title={
          picked.length
            ? `${picked.length} selected · ⇧⌘↵ to ${alwaysClear ? "clear" : "review"}`
            : filter === "waiting"
              ? "Waiting"
              : filters[filter]
        }
        subtitle={
          data
            ? `${count}${visible.some((r) => !r.notifications) ? "+" : ""} ${count === 1 ? "notification" : "notifications"} · ${visible.length} ${visible.length === 1 ? "app" : "apps"}`
            : undefined
        }
      >
        {visible.map(item)}
      </List.Section>
      <List.Section title="Protected Apps Without Notifications">
        {keptOnly.map(item)}
      </List.Section>
    </List>
  );
}
