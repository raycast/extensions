import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { AppSelection, protectSelection } from "./app-selection.tsx";
import { installedApplications, applicationName } from "./applications.ts";
import { runClearNotifications } from "./clear-notifications.ts";
import { toastOptions } from "./feedback.ts";
import { useProtectionExpiry } from "./protection-expiry.ts";
import {
  changeGroups,
  loadGroups,
  DamagedGroups,
  resetDamagedGroups,
} from "./groups.ts";
import { readKeepList } from "./keep-list.ts";
import { listingProblem, listNotificationSources } from "./lib/engine.ts";
import { identifierKey } from "./lib/identifiers.ts";
import type { AppGroup, GroupEdit } from "./lib/groups.ts";

/**
 * Reconcile exact group members against current deliveries and active keep rules for the
 * review screen.
 */
async function load() {
  const [book, listing, rules, installed] = await Promise.all([
    loadGroups(),
    listNotificationSources(),
    readKeepList(),
    installedApplications(),
  ]);
  const kept = new Set(rules.map((r) => identifierKey(r.identifier)));
  const sources = new Map(
    listing.sources.map((s) => [identifierKey(s.identifier), s]),
  );
  const issue = listingProblem(listing);
  const groups = book.groups
    .map((group) => {
      const members = group.apps.map((identifier) => {
        const key = identifierKey(identifier);
        const source = sources.get(key);
        return {
          identifier,
          name: applicationName(installed, identifier),
          path: installed.get(key)?.path,
          protected: kept.has(key),
          waiting: Boolean(source),
          count: source?.notifications ?? 0,
        };
      });
      const targets = members.filter(
        (member) => member.waiting && !member.protected,
      );
      const favorite = book.favoriteId === group.id;
      return { group, members, targets, favorite };
    })
    .sort(
      (a, b) =>
        Number(b.favorite) - Number(a.favorite) ||
        a.group.name.localeCompare(b.group.name),
    );
  return {
    groups,
    nextExpiry: Math.min(...rules.map((rule) => rule.until ?? Infinity)),
    issue,
    available: listing.sources
      .map((source) => source.identifier)
      .filter(Boolean),
  };
}

/**
 * A group with member statuses and the currently eligible subset used to construct a
 * confirmation.
 */
type Entry = Awaited<ReturnType<typeof load>>["groups"][number];

/**
 * Confirm deletion and persist the requested group change. Re-read after success so
 * favorite state is current.
 */
async function update(edit: GroupEdit, refresh: () => void): Promise<void> {
  if (
    edit.kind === "delete" &&
    !(await confirmAlert({
      title: `Delete “${edit.group.name}”?`,
      message:
        "Only this group will be removed. Notifications and protection rules will stay in place.",
      primaryAction: {
        title: "Delete Group",
        style: Alert.ActionStyle.Destructive,
      },
    }))
  )
    return;
  try {
    await changeGroups(edit);
    refresh();
    await showToast({
      style: Toast.Style.Success,
      title: edit.kind === "delete" ? "Group deleted" : "Favorite updated",
    });
  } catch (error) {
    await showFailureToast(error, {
      title: "Could not update notification groups",
    });
  }
}

/**
 * Limit execution to the displayed waiting members. Both confirmation modes
 * recheck group membership and protection under the mutation lock.
 */
async function reviewClear(entry: Entry, refresh: () => void): Promise<void> {
  const { group, targets } = entry;
  if (!targets.length) return;
  try {
    const summary = await runClearNotifications({
      review: { group, approved: targets.map((t) => t.identifier) },
      confirmation: {
        title: `Clear ${group.name}?`,
        message:
          targets
            .map((app) => app.name + (app.count ? ` (${app.count})` : ""))
            .join(", ") + ". Protected apps are skipped.",
        action: "Clear Group",
      },
    });
    if (summary.outcome !== "cancelled") await showToast(toastOptions(summary));
  } catch (error) {
    await showFailureToast(error, { title: "Could not clear this group" });
  }
  refresh();
}

/** Describe the next step accurately when the optional review dialog is skipped. */
function clearGroupTitle(): string {
  return getPreferenceValues<Preferences>().alwaysClear === true
    ? "Clear Group"
    : "Review and Clear Group";
}

/** Return opens a review showing what a group clear would keep. */
function Review({ group }: { group: AppGroup }): React.JSX.Element {
  const { data, isLoading, error, revalidate } = usePromise(load);
  useProtectionExpiry(data?.nextExpiry, revalidate);
  const entry = data?.groups.find((item) => item.group.id === group.id);
  const ready = entry?.targets ?? [];
  const canClear = entry && !data?.issue && ready.length > 0;
  const actions = (
    <ActionPanel>
      {canClear && (
        <Action
          title={clearGroupTitle()}
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          onAction={() => reviewClear(entry, revalidate)}
        />
      )}
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    </ActionPanel>
  );
  return (
    <List
      navigationTitle={entry?.group.name ?? group.name}
      isLoading={isLoading}
      searchBarPlaceholder="Filter group members"
    >
      {!isLoading && !entry && (
        <List.EmptyView
          title={
            error ? "Could not load group" : "Group is no longer available"
          }
          actions={actions}
        />
      )}
      {data?.issue && (
        <List.Item
          title={data.issue.title}
          icon={Icon.Warning}
          actions={actions}
        />
      )}
      <List.Section
        title="Group members"
        subtitle={
          data?.issue
            ? "Check store access"
            : `${ready.length} ready · ${entry?.members.length ?? 0} apps`
        }
      >
        {entry?.members.map((m) => (
          <List.Item
            key={m.identifier}
            title={m.name}
            subtitle={m.name === m.identifier ? undefined : m.identifier}
            icon={m.path ? { fileIcon: m.path } : Icon.AppWindow}
            keywords={[m.identifier]}
            accessories={[
              ...(m.count ? [{ text: String(m.count) }] : []),
              {
                tag: {
                  value: m.protected
                    ? "Protected"
                    : m.waiting
                      ? "Ready"
                      : data?.issue
                        ? "Unknown"
                        : "Quiet",
                  color: m.protected
                    ? Color.Green
                    : m.waiting
                      ? Color.Blue
                      : Color.SecondaryText,
                },
              },
            ]}
            actions={actions}
          />
        ))}
      </List.Section>
    </List>
  );
}

/** Manage saved sets and choose one favorite. Opening a group never clears it. */
export default function Groups(): React.JSX.Element {
  const { data, isLoading, error, revalidate } = usePromise(load);
  useProtectionExpiry(data?.nextExpiry, revalidate);
  const clearTitle = clearGroupTitle();
  const available = data?.available ?? [];
  /**
   * Request confirmation for malformed groups and recheck their validity before any
   * reset.
   */
  async function reset(): Promise<void> {
    if (
      !(await confirmAlert({
        title: "Reset unreadable notification groups?",
        message:
          "This removes all saved groups and their favorite assignment. App protection, counts and notifications stay in place.",
        primaryAction: {
          title: "Reset Groups",
          style: Alert.ActionStyle.Destructive,
        },
      }))
    )
      return;
    try {
      await resetDamagedGroups();
      await showToast({ style: Toast.Style.Success, title: "Groups reset" });
    } catch (reason) {
      await showFailureToast(reason, { title: "No groups reset" });
    }
    revalidate();
  }
  const create = (
    <Action.Push
      title="New Group"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<AppSelection mode="group" available={available} />}
      onPop={revalidate}
    />
  );
  const refresh = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );
  /**
   * Build the selected group’s navigation, protection and destructive actions in that
   * order.
   */
  function actions(entry: Entry): React.JSX.Element {
    const { group, favorite, targets } = entry;
    return (
      <ActionPanel>
        <Action.Push
          title="Review Group"
          icon={Icon.Eye}
          target={<Review group={group} />}
          onPop={revalidate}
        />
        <Action.Push
          title="Edit Group"
          icon={Icon.Pencil}
          shortcut={Keyboard.Shortcut.Common.Edit}
          target={
            <AppSelection mode="group" group={group} available={available} />
          }
          onPop={revalidate}
        />
        {!data?.issue && targets.length > 0 && (
          <Action
            title={clearTitle}
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            onAction={() => reviewClear(entry, revalidate)}
          />
        )}
        <Action
          title={favorite ? "Remove Favorite" : "Make Favorite"}
          icon={favorite ? Icon.StarDisabled : Icon.Star}
          onAction={() =>
            update({ kind: "favorite", group, enabled: !favorite }, revalidate)
          }
        />
        <ActionPanel.Section title="Protection">
          <Action
            title="Protect Group for One Hour"
            icon={Icon.Clock}
            onAction={() => protectSelection(group.apps, "hour", revalidate)}
          />
          <Action
            title="Protect Group Until Tomorrow"
            icon={Icon.Calendar}
            onAction={() =>
              protectSelection(group.apps, "tomorrow", revalidate)
            }
          />
        </ActionPanel.Section>
        <ActionPanel.Section>
          {create}
          {refresh}
          <Action
            title="Clear Confirmation Settings"
            icon={Icon.Gear}
            onAction={openExtensionPreferences}
          />
          <Action
            title="Delete Group"
            style={Action.Style.Destructive}
            icon={Icon.Trash}
            onAction={() => update({ kind: "delete", group }, revalidate)}
          />
        </ActionPanel.Section>
      </ActionPanel>
    );
  }
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Find a group or app">
      {!isLoading && !data?.groups.length && (
        <List.EmptyView
          title={
            error
              ? "Could not read saved groups"
              : "Create a notification group"
          }
          description={
            error
              ? "Refresh to retry. No saved data was changed."
              : "Group apps you clear together. A favorite can be cleared directly from a hotkey."
          }
          icon={error ? Icon.Warning : Icon.Layers}
          actions={
            <ActionPanel>
              {!error && create}
              {refresh}
              {error instanceof DamagedGroups && (
                <Action
                  title="Reset Unreadable Groups"
                  style={Action.Style.Destructive}
                  icon={Icon.Trash}
                  onAction={reset}
                />
              )}
            </ActionPanel>
          }
        />
      )}
      {data?.groups.length && data.issue ? (
        <List.Item
          icon={Icon.Warning}
          title={data.issue.title}
          actions={<ActionPanel>{refresh}</ActionPanel>}
        />
      ) : null}
      {data?.groups.map((entry) => (
        <List.Item
          key={entry.group.id}
          title={entry.group.name}
          icon={
            entry.favorite
              ? { source: Icon.Star, tintColor: Color.Yellow }
              : Icon.Layers
          }
          subtitle={entry.members.map((m) => m.name).join(", ")}
          keywords={entry.members.flatMap((m) => [m.name, m.identifier])}
          accessories={[
            ...(entry.favorite
              ? [{ tag: { value: "Favorite", color: Color.Yellow } }]
              : []),
            {
              text: data?.issue
                ? "Unavailable"
                : `${entry.targets.length} of ${entry.members.length} ready`,
            },
          ]}
          actions={actions(entry)}
        />
      ))}
    </List>
  );
}
