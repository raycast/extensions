import { Action, ActionPanel, Icon, launchCommand, LaunchType, List } from "@raycast/api";
import { useCachedPromise, useLocalStorage, withAccessToken } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import {
  AgendaActions,
  AgendaNavActions,
  OptimisticForOps,
  ScheduleData,
  useAgendaMutations,
} from "./components/agenda-actions";
import { AgendaItem } from "./components/agenda-item";
import { useCalendars } from "./components/calendar-fields";
import { SearchView } from "./components/search-view";
import { refusalView } from "./components/states";
import { reassignProvider } from "./lib/oauth";
import { ApiError, countInbox, getSchedule, getScheduleRange, inboxCountLabel } from "./lib/api";
import { showApiError } from "./lib/feedback";
import { crossShortcut } from "./lib/shortcuts";
import { addDaysISO, relativeDayLabel, todayISO } from "./lib/format";
import {
  groupNames,
  taskGroupId,
  buildRangeAgenda,
  buildTodayModel,
  collectAgendaFilters,
  DayAgenda,
  eventMatchesFilter,
  nowWallClock,
  passesKindFilter,
  TodaySection,
} from "./lib/schedule-model";
import { transformEvents } from "./lib/agenda-optimistic";
import { webDayUrl } from "./lib/wire";

type AgendaScope = "day" | "week";
const WEEK_DAYS = 7;

const SECTION_TITLES: Record<TodaySection, string> = {
  now: "Now",
  upNext: "Up next",
  later: "Later",
  done: "Done",
};

/** Session filters that hide blocks by kind. Shared by the day and week views. */
interface KindFilter {
  hideNonBlocking: boolean;
  hideReference: boolean;
  onToggleNonBlocking: () => void;
  onToggleReference: () => void;
}

/** The Agenda command: a single day (default) or the next week, one toggle apart. */
function Command() {
  // Persist the scope and kind toggles across launches (useState resets on close).
  const scopeStore = useLocalStorage<AgendaScope>("agenda.scope", "day");
  const { value: storedScope, setValue: setScope } = scopeStore;
  const scope = storedScope ?? "day";
  const nonBlockingStore = useLocalStorage("agenda.hideNonBlocking", false);
  const { value: hideNonBlocking, setValue: setHideNonBlocking } = nonBlockingStore;
  const referenceStore = useLocalStorage("agenda.hideReference", false);
  const { value: hideReference, setValue: setHideReference } = referenceStore;
  const onToggleScope = () => setScope(scope === "day" ? "week" : "day");
  const hideNB = hideNonBlocking ?? false;
  const hideRef = hideReference ?? false;
  const kind: KindFilter = {
    hideNonBlocking: hideNB,
    hideReference: hideRef,
    onToggleNonBlocking: () => setHideNonBlocking(!hideNB),
    onToggleReference: () => setHideReference(!hideRef),
  };
  // Pick no view until the stored values load — once. Else a stored Week first
  // mounts DayView, which sends a fetch that the command then discards. A plain
  // gate re-checks isLoading on every render, and useLocalStorage.setValue
  // re-enters isLoading on revalidation, so any toggle/scope change would unmount
  // the live view and drop its state. Latch the gate to the first settled read.
  const storedLoaded = useRef(false);
  if (!(scopeStore.isLoading || nonBlockingStore.isLoading || referenceStore.isLoading)) storedLoaded.current = true;
  if (!storedLoaded.current) return <List isLoading />;
  return scope === "day" ? (
    <DayView scope={scope} onToggleScope={onToggleScope} kind={kind} />
  ) : (
    <WeekView scope={scope} onToggleScope={onToggleScope} kind={kind} />
  );
}

/** The Day / Week switch, shared by both views' Navigate section. */
function ScopeToggle(props: { scope: AgendaScope; onToggle: () => void }) {
  return (
    <Action
      title={props.scope === "day" ? "Show Week" : "Show Day"}
      icon={props.scope === "day" ? Icon.Calendar : Icon.Sun}
      shortcut={crossShortcut({ modifiers: ["cmd", "shift"], key: "w" })}
      onAction={props.onToggle}
    />
  );
}

/** The two kind-visibility toggles, shared by both views' Filter section. */
function KindFilterActions(props: KindFilter) {
  return (
    <>
      <Action
        title={props.hideNonBlocking ? "Show Non-Blocking Blocks" : "Hide Non-Blocking Blocks"}
        icon={props.hideNonBlocking ? Icon.Eye : Icon.EyeDisabled}
        onAction={props.onToggleNonBlocking}
      />
      <Action
        title={props.hideReference ? "Show Reference Blocks" : "Hide Reference Blocks"}
        icon={props.hideReference ? Icon.Eye : Icon.EyeDisabled}
        onAction={props.onToggleReference}
      />
    </>
  );
}

/** Open the full-text search over every block, from inside the agenda. */
function SearchAction() {
  return (
    <Action.Push
      title="Search Blocks…"
      icon={Icon.MagnifyingGlass}
      // Raycast on Windows binds ctrl+f to the Emacs "move right" key by default.
      shortcut={crossShortcut({ modifiers: ["cmd"], key: "f" }, { modifiers: ["ctrl", "shift"], key: "f" })}
      target={<SearchView />}
    />
  );
}

// --- Day view (Now / Up next / Later / Done, with day-nav) -------------------

function DayView(props: { scope: AgendaScope; onToggleScope: () => void; kind: KindFilter }) {
  const [date, setDate] = useState(todayISO());
  const [showingDetail, setShowingDetail] = useState(true);
  const [filter, setFilter] = useState("all");
  const {
    data: fetched,
    isLoading,
    revalidate,
    mutate,
  } = useCachedPromise(getSchedule, [date], {
    // Reuse only this date's cache. A previous day's payload can arrive before
    // isLoading turns true and would be remembered under the new date.
    keepPreviousData: false,
  });
  const data = useLastGood(fetched, date, isLoading);
  // The first view uses the device date. The account timezone can put "today" on
  // another date, so move to the account day once, unless the user moved first.
  const anchored = useRef(false);
  useEffect(() => {
    if (anchored.current || isLoading || !fetched?.ok) return;
    anchored.current = true;
    const accountDay = nowWallClock(fetched.data.now).date;
    if (accountDay !== date) setDate(accountDay);
  }, [fetched, isLoading]);
  const {
    mutate: applyMutation,
    lastUndoToken,
    runUndo,
  } = useAgendaMutations({ revalidate, optimistic: { mutate, forOps: buildOptimistic } });
  const { calendars, defaultId: defaultCalendarId } = useCalendars();

  const todayIso = data?.ok ? nowWallClock(data.data.now).date : todayISO();
  const dayLabel = relativeDayLabel(date, todayIso);

  // Act on the last settled verdict: a cached refusal on mount can be stale, and a
  // shown refusal stays mounted during its own revalidate, so ReauthView does not sign in again.
  const refused = useRef(false);
  if (!isLoading) refused.current = Boolean(data && !data.ok);
  if (data && !data.ok && refused.current) return refusalView(data, revalidate);

  const model = data?.ok ? buildTodayModel(data.data, date) : null;

  // Reset the filter on a day change; a day's areas may not exist on the next.
  function goToDay(delta: number) {
    anchored.current = true;
    setFilter("all");
    setDate(addDaysISO(date, delta));
  }

  function navSection() {
    return (
      <>
        <ActionPanel.Section title="Filter">
          <KindFilterActions {...props.kind} />
        </ActionPanel.Section>
        <ActionPanel.Section title="Navigate">
          <Action
            title="Previous Day"
            icon={Icon.ArrowLeft}
            shortcut={crossShortcut({ modifiers: ["cmd"], key: "arrowLeft" })}
            onAction={() => goToDay(-1)}
          />
          <Action
            title="Next Day"
            icon={Icon.ArrowRight}
            shortcut={crossShortcut({ modifiers: ["cmd"], key: "arrowRight" })}
            onAction={() => goToDay(1)}
          />
          <ScopeToggle scope={props.scope} onToggle={props.onToggleScope} />
          <SearchAction />
          <AgendaNavActions
            showingDetail={showingDetail}
            onToggleDetail={() => setShowingDetail((on) => !on)}
            onRefresh={revalidate}
          />
        </ActionPanel.Section>
      </>
    );
  }

  const sections: TodaySection[] = ["now", "upNext", "later", "done"];
  const filterOptions = model ? collectAgendaFilters(model) : { areas: [], activities: [] };
  const hasFilters = filterOptions.areas.length > 0 || filterOptions.activities.length > 0;
  const { hideNonBlocking, hideReference } = props.kind;
  // Filter each section once; the render and the emptiness check both read this.
  const filtered = model
    ? sections.map(
        (key) =>
          [
            key,
            model.sections[key].filter(
              (e) => eventMatchesFilter(e, model, filter) && passesKindFilter(e, hideNonBlocking, hideReference),
            ),
          ] as const,
      )
    : [];
  const isEmpty = model ? filtered.every(([, events]) => events.length === 0) : Boolean(data?.ok && !isLoading);
  const totalEvents = model ? sections.reduce((sum, key) => sum + model.sections[key].length, 0) : 0;
  const isFiltered = (filter !== "all" || hideNonBlocking || hideReference) && totalEvents > 0;
  // A task row names its group, also when the filter hides the group row.
  const groupsOfDay = groupNames(model ? sections.flatMap((key) => model.sections[key]) : []);

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={Boolean(model) && !isEmpty && showingDetail}
      navigationTitle={`Agenda · ${dayLabel}`}
      searchBarPlaceholder="Filter blocks by name, area, or activity"
      searchBarAccessory={
        model && hasFilters ? (
          <List.Dropdown tooltip="Filter by area or activity" value={filter} onChange={setFilter}>
            <List.Dropdown.Item title="All Blocks" value="all" />
            {filterOptions.areas.length > 0 && (
              <List.Dropdown.Section title="Areas">
                {filterOptions.areas.map((area) => (
                  <List.Dropdown.Item
                    key={area.id}
                    title={area.name}
                    value={`area:${area.id}`}
                    icon={{ source: Icon.Dot, tintColor: area.color }}
                  />
                ))}
              </List.Dropdown.Section>
            )}
            {filterOptions.activities.length > 0 && (
              <List.Dropdown.Section title="Activities">
                {filterOptions.activities.map((activity) => (
                  <List.Dropdown.Item key={activity.id} title={activity.name} value={`activity:${activity.id}`} />
                ))}
              </List.Dropdown.Section>
            )}
          </List.Dropdown>
        ) : undefined
      }
    >
      {model &&
        filtered.map(([key, events]) => {
          if (events.length === 0) return null;
          return (
            <List.Section key={key} title={SECTION_TITLES[key]} subtitle={String(events.length)}>
              {events.map((event) => (
                <AgendaItem
                  key={`${event.id}-${event.start}`}
                  event={event}
                  areas={model.areas}
                  activityTypes={model.activityTypes}
                  calendars={calendars}
                  defaultCalendarId={defaultCalendarId}
                  isShowingDetail={showingDetail}
                  groupName={groupsOfDay.get(taskGroupId(event) ?? "")}
                  actions={
                    <AgendaActions
                      event={event}
                      date={date}
                      todayIso={todayIso}
                      areas={model.areas}
                      activityTypes={model.activityTypes}
                      mutate={applyMutation}
                      lastUndoToken={lastUndoToken}
                      runUndo={runUndo}
                      nav={navSection()}
                      onChanged={revalidate}
                    />
                  }
                />
              ))}
            </List.Section>
          );
        })}
      {isEmpty && (
        <List.EmptyView
          icon={isFiltered ? Icon.Filter : Icon.Calendar}
          title={isFiltered ? "No blocks match" : "Nothing planned"}
          description={
            isFiltered
              ? "Pick another area or activity, or clear the filter."
              : `You have no blocks for ${dayLabel.toLowerCase()}.`
          }
          actions={
            <ActionPanel>
              {isFiltered && (
                <Action
                  title="Clear Filter"
                  icon={Icon.XMarkCircle}
                  onAction={() => {
                    setFilter("all");
                    if (hideNonBlocking) props.kind.onToggleNonBlocking();
                    if (hideReference) props.kind.onToggleReference();
                  }}
                />
              )}
              <Action
                title="Add Block…"
                icon={Icon.Plus}
                onAction={() => launchCommand({ name: "add", type: LaunchType.UserInitiated, context: { date } })}
              />
              <OpenInboxAction />
              {navSection()}
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}

/**
 * "Open Inbox (N)" on an empty day. GET /schedule has no Inbox count, so the
 * action reads it. An empty Inbox or a failed read hides the action.
 */
function OpenInboxAction() {
  const { data } = useCachedPromise(countInbox, []);
  const label = data?.ok ? inboxCountLabel(data.data) : undefined;
  if (!label) return null;
  return (
    <Action
      title={`Open Inbox (${label})`}
      icon={Icon.Tray}
      onAction={() => launchCommand({ name: "inbox", type: LaunchType.UserInitiated })}
    />
  );
}

/**
 * Build an optimistic cache transform from a 1-op reflect / delete / shift batch.
 * The row updates instantly; `mutate` reconciles or rolls back after the call.
 * An update op returns undefined — it goes through the plain (revalidate) path.
 */
const buildOptimistic: OptimisticForOps<ScheduleData> = (ops) => {
  if (ops.length !== 1) return undefined;
  const op = ops[0];
  if (op.op !== "reflect" && op.op !== "delete" && op.op !== "shift") return undefined;
  return (current) => {
    if (!current || !current.ok) return current;
    return {
      ...current,
      data: {
        ...current.data,
        days: current.data.days.map((day) => ({
          ...day,
          events: transformEvents(day.events ?? [], op),
        })),
      },
    };
  };
};

/** The same reflect / delete / shift transform, over the week cache (days[]). */
const buildWeekOptimistic: OptimisticForOps<WeekResult | undefined> = (ops) => {
  if (ops.length !== 1) return undefined;
  const op = ops[0];
  if (op.op !== "reflect" && op.op !== "delete" && op.op !== "shift") return undefined;
  return (current) => {
    if (!current || !current.ok) return current;
    return {
      ...current,
      days: current.days.map((day) => ({
        ...day,
        model: { ...day.model, events: transformEvents(day.model.events, op) },
      })),
    };
  };
};

// --- Week view (next 7 days, one section per day) ----------------------------

interface WeekDay {
  date: string;
  model: DayAgenda;
}

function WeekView(props: { scope: AgendaScope; onToggleScope: () => void; kind: KindFilter }) {
  const [showingDetail, setShowingDetail] = useState(true);
  const {
    data: fetched,
    isLoading,
    revalidate,
    mutate: cacheMutate,
  } = useCachedPromise(loadWeek, [todayISO()], {
    keepPreviousData: true,
  });
  const data = useLastGood(fetched, "week", isLoading);
  const { mutate, lastUndoToken, runUndo } = useAgendaMutations<WeekResult | undefined>({
    revalidate,
    optimistic: { mutate: cacheMutate, forOps: buildWeekOptimistic },
  });
  const { calendars, defaultId: defaultCalendarId } = useCalendars();

  // Act on the last settled verdict: a cached refusal on mount can be stale, and a
  // shown refusal stays mounted during its own revalidate, so ReauthView does not sign in again.
  const refused = useRef(false);
  if (!isLoading) refused.current = Boolean(data && !data.ok);
  if (data && !data.ok && refused.current) return refusalView(data, revalidate);

  const todayIso = data?.ok ? data.todayIso : todayISO();
  const days = data?.ok ? data.days : [];
  const { hideNonBlocking, hideReference } = props.kind;
  const filteredDays = days.map((day) => ({
    day,
    events: day.model.events.filter((e) => passesKindFilter(e, hideNonBlocking, hideReference)),
  }));
  const hasAnyEvent = filteredDays.some((f) => f.events.length > 0);
  // The week keeps an overnight group on its first day only, so read the names from every day.
  const weekGroups = groupNames(days.flatMap((day) => day.model.events));

  function navSection() {
    return (
      <>
        <ActionPanel.Section title="Filter">
          <KindFilterActions {...props.kind} />
        </ActionPanel.Section>
        <ActionPanel.Section title="Navigate">
          <ScopeToggle scope={props.scope} onToggle={props.onToggleScope} />
          <SearchAction />
          <AgendaNavActions
            showingDetail={showingDetail}
            onToggleDetail={() => setShowingDetail((on) => !on)}
            onRefresh={revalidate}
          />
        </ActionPanel.Section>
      </>
    );
  }

  function placeholderActions(date: string) {
    return (
      <ActionPanel>
        <Action
          title="Add Block…"
          icon={Icon.Plus}
          onAction={() => launchCommand({ name: "add", type: LaunchType.UserInitiated, context: { date } })}
        />
        <Action.OpenInBrowser title="Open Day in Reassign" url={webDayUrl(date)} />
        {navSection()}
      </ActionPanel>
    );
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={hasAnyEvent && showingDetail}
      navigationTitle={`Agenda · Next ${WEEK_DAYS} Days`}
      searchBarPlaceholder="Filter blocks by name, area, or activity"
    >
      {filteredDays.map(({ day, events }) => (
        <List.Section key={day.date} title={relativeDayLabel(day.date, todayIso)} subtitle={String(events.length)}>
          {events.length === 0 ? (
            <List.Item
              icon={day.model.events.length > 0 ? Icon.EyeDisabled : Icon.Calendar}
              title={
                day.model.events.length > 0
                  ? "All blocks hidden by the filter"
                  : "Nothing planned — press Enter to add a block"
              }
              actions={placeholderActions(day.date)}
            />
          ) : (
            events.map((event) => (
              <AgendaItem
                key={`${event.id}-${event.start}`}
                event={event}
                areas={day.model.areas}
                activityTypes={day.model.activityTypes}
                calendars={calendars}
                defaultCalendarId={defaultCalendarId}
                isShowingDetail={showingDetail}
                groupName={weekGroups.get(taskGroupId(event) ?? "")}
                actions={
                  <AgendaActions
                    event={event}
                    date={day.date}
                    todayIso={todayIso}
                    areas={day.model.areas}
                    activityTypes={day.model.activityTypes}
                    mutate={mutate}
                    lastUndoToken={lastUndoToken}
                    runUndo={runUndo}
                    nav={navSection()}
                    onChanged={revalidate}
                  />
                }
              />
            ))
          )}
        </List.Section>
      ))}
    </List>
  );
}

export default withAccessToken(reassignProvider)(Command);

// A blip in the connection. A refusal for auth or subscription still takes the full screen.
const TRANSIENT_CODES: ReadonlySet<string> = new Set(["network", "internal", "rate_limited"]);

/**
 * Keep the last good payload for `key` over a transient error, and show a toast.
 * The API returns errors as values, so the cache stores them and a blip would
 * otherwise replace the list. A cached error shows as loading while it refetches.
 */
function useLastGood<T extends { ok: true }>(
  data: T | ApiError | undefined,
  key: string,
  isLoading: boolean,
): T | ApiError | undefined {
  const last = useRef<{ key: string; value: T } | undefined>(undefined);
  // Only a fresh payload counts. keepPreviousData can hold another key's payload while it loads,
  // but a mount-time cache hit arrives with isLoading: true — record it for its own key anyway.
  if (data?.ok && (!isLoading || last.current?.key !== key)) last.current = { key, value: data };
  const kept = last.current?.key === key ? last.current.value : undefined;
  const transient = data && !data.ok && TRANSIENT_CODES.has(data.code) ? data : undefined;
  useEffect(() => {
    if (transient && kept && !isLoading) void showApiError(transient);
  }, [data, isLoading]);
  if (!transient) return data;
  if (kept) return kept;
  return isLoading ? undefined : data;
}

type WeekResult = { ok: true; todayIso: string; days: WeekDay[] } | ApiError;

// Read the whole week in one range call, then map to one agenda per day. The
// account "today" can be one day off the device day, so read one day on each
// side and start the 7 days on the account day.
async function loadWeek(deviceDay: string): Promise<WeekResult> {
  const result = await getScheduleRange(addDaysISO(deviceDay, -1), addDaysISO(deviceDay, WEEK_DAYS));
  if (!result.ok) return result;
  const todayIso = nowWallClock(result.data.now).date;
  const dates = Array.from({ length: WEEK_DAYS }, (_, i) => addDaysISO(todayIso, i));
  const days = buildRangeAgenda(result.data, dates).map((model) => ({ date: model.date, model }));
  return { ok: true, todayIso, days };
}
