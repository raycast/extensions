import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Icon,
  Keyboard,
  launchCommand,
  LaunchType,
  List,
  LocalStorage,
  showToast,
  Toast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { isBookmarked, parseBookmarks, toggle } from "./lib/bookmarks";
import {
  Category,
  dayTitle,
  eventLabel,
  eventNote,
  Filter,
  filterEvents,
  formatDate,
  formatTime,
  historiesInRange,
  Kind,
  keywords,
  Range,
  summary,
  TimelineEvent,
  versionText,
} from "./lib/events";
import { comparisonMarkdown, escapeMarkdown, listVersion } from "./lib/presentation";
import { compareProfilesNow, countText, loadProfiles } from "./lib/profileSources";
import { loadTimeline, Problem } from "./lib/sources";
import { profileStore } from "./profileStore";

const FILTERS: Record<Filter, { title: string; icon: Icon }> = {
  all: { title: "All Events", icon: Icon.List },
  software: { title: "Software", icon: Icon.Box },
  system: { title: "System", icon: Icon.ComputerChip },
  security: { title: "Security", icon: Icon.Shield },
  profiles: { title: "Profiles", icon: Icon.Gear },
  bookmarked: { title: "Bookmarked", icon: Icon.Star },
};

const RANGES: Record<Range, string> = {
  today: "Today",
  yesterday: "Since Yesterday",
  week: "Last 7 Days",
  month: "Last 30 Days",
};

const DEFAULT_RANGE: Range = "week";

const VERSION_SOURCES: Record<NonNullable<TimelineEvent["versionSource"]>, string> = {
  history: "Install History",
  package: "Installer Package",
  file: "Installer File Name",
};

const COLORS: Record<Category, Color> = {
  software: Color.Blue,
  system: Color.Orange,
  security: Color.Green,
  profiles: Color.Purple,
};
const ICONS: Record<Kind, Icon> = {
  package: Icon.Box,
  macos: Icon.ComputerChip,
  "security-data": Icon.Shield,
  restart: Icon.Power,
  profile: Icon.Gear,
};

function EventDetail({ event }: { event: TimelineEvent }) {
  const compared = comparisonMarkdown(event);
  if (compared) return <List.Item.Detail markdown={compared} />;
  const version = versionText(event);
  const { profile } = event;
  return (
    <List.Item.Detail
      markdown={`## ${escapeMarkdown(event.title)}\n\n${eventLabel(event)}\n\n${eventNote(event)}`}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="Time" text={formatDate(event.date)} />
          {version && <List.Item.Detail.Metadata.Label title="Version" text={version} />}
          {event.versionSource && (
            <List.Item.Detail.Metadata.Label title="Version Source" text={VERSION_SOURCES[event.versionSource]} />
          )}
          {event.previous && (
            <List.Item.Detail.Metadata.Label title="Previous Record" text={formatDate(event.previous.date)} />
          )}
          <List.Item.Detail.Metadata.Label title="Source" text={event.source} />
          {event.process && <List.Item.Detail.Metadata.Label title="Process" text={event.process} />}
          {profile && (
            <>
              <List.Item.Detail.Metadata.Separator />
              <List.Item.Detail.Metadata.Label title="Scope" text={profile.scope} />
              {profile.organization && (
                <List.Item.Detail.Metadata.Label title="Organization" text={profile.organization} />
              )}
              {profile.installSource && (
                <List.Item.Detail.Metadata.Label title="Install Source" text={profile.installSource} />
              )}
              <List.Item.Detail.Metadata.Label title="Profile ID" text={profile.identifier} />
              {profile.uuid && <List.Item.Detail.Metadata.Label title="UUID" text={profile.uuid} />}
            </>
          )}
          {event.packageIds.length > 0 && <List.Item.Detail.Metadata.Separator />}
          {event.packageIds.map((id, index) => (
            <List.Item.Detail.Metadata.Label key={id} title={index === 0 ? "Package ID" : ""} text={id} />
          ))}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

interface Controls {
  bookmarks: string[][];
  toggleBookmark: (event: TimelineEvent) => void;
  reloadBookmarks: () => void;
}

function EventItem(props: {
  event: TimelineEvent;
  controls: Controls;
  history?: { records: TimelineEvent[]; range: Range };
  extraActions?: React.ReactNode;
}) {
  const { event, controls, history, extraActions } = props;
  const bookmarked = isBookmarked(event, controls.bookmarks);
  const version = listVersion(event);
  return (
    <List.Item
      id={event.id}
      title={event.title}
      keywords={keywords(event)}
      icon={{ source: ICONS[event.kind], tintColor: COLORS[event.category] }}
      accessories={[
        ...(bookmarked ? [{ icon: { source: Icon.Star, tintColor: Color.Yellow } }] : []),
        ...(version ? [{ text: version }] : []),
        { text: formatTime(event.date) },
      ]}
      detail={<EventDetail event={event} />}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            {history && history.records.length > 1 && (
              <Action.Push
                title="Show History"
                icon={Icon.Clock}
                target={<History records={history.records} range={history.range} />}
                onPop={controls.reloadBookmarks}
              />
            )}
            <Action.CopyToClipboard title="Copy Summary" icon={Icon.Clipboard} content={summary(event)} />
            {event.profile && (
              <Action.CopyToClipboard
                title="Copy Profile ID"
                icon={Icon.Clipboard}
                content={event.profile.identifier}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            )}
            {event.packageIds.length > 0 && (
              <Action.CopyToClipboard
                title={event.packageIds.length > 1 ? "Copy Package IDs" : "Copy Package ID"}
                icon={Icon.Clipboard}
                content={event.packageIds.join("\n")}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            )}
            <Action
              title={bookmarked ? "Remove Bookmark" : "Bookmark"}
              icon={bookmarked ? Icon.StarDisabled : Icon.Star}
              shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
              onAction={() => controls.toggleBookmark(event)}
            />
          </ActionPanel.Section>
          {extraActions}
        </ActionPanel>
      }
    />
  );
}

const readBookmarks = async () => parseBookmarks(await LocalStorage.getItem<string>("bookmarks"));

/** The pushed history has its own copy, so every change starts from what is stored. */
function useBookmarks() {
  const { data, isLoading, revalidate } = usePromise(readBookmarks);
  const bookmarks = useMemo(() => data ?? [], [data]);
  const toggleBookmark = async (event: TimelineEvent) => {
    await LocalStorage.setItem("bookmarks", JSON.stringify(toggle(await readBookmarks(), event)));
    await revalidate();
  };
  return { bookmarks, toggleBookmark, reloadBookmarks: revalidate, isLoading };
}

/** The comparison is on exactly while data is stored. */
function useProfileComparison(reload: () => void) {
  const { data: isOn, revalidate } = usePromise(async () => Boolean(await profileStore.read()));
  const refresh = async () => {
    await revalidate();
    reload();
  };

  // Raycast starts a command's background refresh only after the user has opened it once.
  const startHourlyCheck = async () => {
    try {
      await launchCommand({ name: "record-profiles", type: LaunchType.UserInitiated });
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not start the hourly check",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const enable = async () => {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Recording profile settings…" });
    try {
      const { recorded, problems } = await compareProfilesNow(profileStore);
      const complete = problems.length === 0;
      toast.style = complete ? Toast.Style.Success : Toast.Style.Failure;
      toast.title = complete ? "Profile comparison is on" : "Profile comparison is on, but incomplete";
      const result = [`${countText(recorded, "profile")} recorded.`, ...problems].join(" ");
      toast.message = `${result} Run Record Profile Changes once to start the hourly check.`;
      toast.primaryAction = { title: "Start Hourly Check", onAction: startHourlyCheck };
      await refresh();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not record profiles";
      toast.message = error instanceof Error ? error.message : String(error);
      await refresh();
    }
  };

  const remove = async () => {
    const confirmed = await confirmAlert({
      title: "Delete Stored Profile Data?",
      message: "Removes recorded settings and changes and turns the comparison off. Bookmarks are kept.",
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    try {
      await profileStore.delete();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not delete the stored profile data",
        message: error instanceof Error ? error.message : String(error),
      });
    }
    await refresh();
  };

  return { isOn, enable, remove };
}

/** The records of one package or profile within the range of the timeline. */
function History({ records, range }: { records: TimelineEvent[]; range: Range }) {
  const controls = useBookmarks();
  return (
    <List
      isShowingDetail
      navigationTitle={`History: ${records[0].title}`}
      searchBarPlaceholder={`Search history · ${RANGES[range]}`}
    >
      {records.map((event) => (
        <List.Section key={event.id} title={dayTitle(event.date)}>
          <EventItem event={event} controls={controls} />
        </List.Section>
      ))}
    </List>
  );
}

/** A problem with a source, or a note on a normal limit of it. */
function ProblemItem({ problem, actions }: { problem: Problem; actions: React.ReactNode }) {
  const { source, message, note } = problem;
  return (
    <List.Item
      title={source}
      icon={
        note ? { source: Icon.Info, tintColor: Color.SecondaryText } : { source: Icon.Warning, tintColor: Color.Orange }
      }
      detail={<List.Item.Detail markdown={`## ${source}\n\n${message}`} />}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Message" icon={Icon.Clipboard} content={`${source}: ${message}`} />
          {actions}
        </ActionPanel>
      }
    />
  );
}

const loadAll = () => loadTimeline(undefined, undefined, () => loadProfiles(profileStore));

export default function Command() {
  const { data, isLoading, revalidate } = usePromise(loadAll);
  const comparison = useProfileComparison(revalidate);
  const controls = useBookmarks();
  const { bookmarks } = controls;
  const [range, setRange] = useState<Range>(DEFAULT_RANGE);
  const [filter, setFilter] = useState<Filter>("all");
  const [searchText, setSearchText] = useState("");

  const resetFilters = () => {
    setSearchText("");
    setFilter("all");
    setRange(DEFAULT_RANGE);
  };

  const events = data?.events ?? [];
  const visible = filterEvents(events, { range, filter, bookmarks });
  const problems = (data?.problems ?? []).filter((problem) => !problem.note);
  // A note goes with the events of its category. Under All Events it does not replace the view of an empty range.
  const notes = (data?.problems ?? []).filter(
    ({ note }) => note && (filter === note || (filter === "all" && visible.length > 0)),
  );

  const days = new Map<string, TimelineEvent[]>();
  for (const event of visible) {
    const day = dayTitle(event.date);
    days.set(day, [...(days.get(day) ?? []), event]);
  }

  const histories = historiesInRange(events, range);
  const historyOf = (event: TimelineEvent) => {
    const records = event.historyKey ? histories.get(event.historyKey) : undefined;
    return records && { records, range };
  };

  const viewActions = (
    <ActionPanel.Section>
      <ActionPanel.Submenu title="Filter" icon={Icon.Filter} shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}>
        {(Object.keys(FILTERS) as Filter[]).map((value) => (
          <Action
            key={value}
            title={FILTERS[value].title}
            icon={value === filter ? Icon.Checkmark : FILTERS[value].icon}
            onAction={() => setFilter(value)}
          />
        ))}
      </ActionPanel.Submenu>
      {filter !== "all" && (
        <Action
          title="Show All Events"
          icon={Icon.XMarkCircle}
          shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
          onAction={() => setFilter("all")}
        />
      )}
      {range !== "month" && (
        <Action title="Show Last 30 Days" icon={Icon.Calendar} onAction={() => setRange("month")} />
      )}
      <Action
        title="Reset Filters"
        icon={Icon.RotateAntiClockwise}
        shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
        onAction={resetFilters}
      />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
      {comparison.isOn === false && (
        <Action title="Compare Profile Settings" icon={Icon.Switch} onAction={comparison.enable} />
      )}
      {comparison.isOn && (
        <Action
          title="Delete Stored Profile Data"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          onAction={comparison.remove}
        />
      )}
    </ActionPanel.Section>
  );

  return (
    <List
      isLoading={isLoading || controls.isLoading}
      isShowingDetail={visible.length > 0 || problems.length > 0 || notes.length > 0}
      searchBarPlaceholder="Search by name, package or profile ID or process"
      searchText={searchText}
      onSearchTextChange={setSearchText}
      // Raycast stops filtering on its own once the search text is controlled.
      filtering
      searchBarAccessory={
        <List.Dropdown tooltip="Time Range" value={range} onChange={(value) => setRange(value as Range)}>
          {(Object.keys(RANGES) as Range[]).map((value) => (
            <List.Dropdown.Item key={value} value={value} title={RANGES[value]} />
          ))}
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={Icon.Clock}
        title={isLoading ? "Reading your Mac's history…" : "No Events"}
        description={isLoading ? undefined : `Nothing recorded for ${FILTERS[filter].title} · ${RANGES[range]}`}
        actions={<ActionPanel>{viewActions}</ActionPanel>}
      />
      {[...days].map(([day, dayEvents]) => (
        <List.Section key={day} title={day} subtitle={filter === "all" ? undefined : FILTERS[filter].title}>
          {dayEvents.map((event) => (
            <EventItem
              key={event.id}
              event={event}
              controls={controls}
              history={historyOf(event)}
              extraActions={viewActions}
            />
          ))}
        </List.Section>
      ))}
      {problems.length > 0 && (
        <List.Section title="Source Problems">
          {problems.map((problem, index) => (
            <ProblemItem key={`${problem.source} ${index}`} problem={problem} actions={viewActions} />
          ))}
        </List.Section>
      )}
      {notes.length > 0 && (
        <List.Section title="Notes">
          {notes.map((note, index) => (
            <ProblemItem key={`${note.source} ${index}`} problem={note} actions={viewActions} />
          ))}
        </List.Section>
      )}
    </List>
  );
}
