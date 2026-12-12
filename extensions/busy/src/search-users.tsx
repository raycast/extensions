import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  LaunchType,
  List,
  Toast,
  confirmAlert,
  launchCommand,
  open,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import { BusyAuthError, authErrorMessage } from "./lib/api";
import { localDate } from "./lib/bookings-store";
import { timelineUrl } from "./lib/config";
import { LoginError } from "./lib/login";
import { shouldStartFirstRefresh } from "./lib/schedule";
import { getOffices, officeByName } from "./lib/offices";
import type { PersonStatus } from "./lib/bookings-logic";
import { PersonBookings, personBookings, statusOf } from "./lib/person-bookings";
import {
  hasData,
  firstRefreshAttemptAt,
  hasEverRefreshed,
  idText,
  markFirstRefreshAttempt,
  markUsed,
  openMembership,
  preferredMembership,
  readSavedBookings,
  refreshActiveOffice,
  refreshAll,
} from "./lib/busy";
import { LIFECYCLE_COLOR, PersonDetail, STATUS_COLOR } from "./components/person-detail";
import {
  Database,
  Membership,
  Person,
  buildPeople,
  changeOfficeUser,
  loadDatabase,
  isAutoHidden,
  matchKey,
  tagMemberships,
  updateDatabase,
} from "./lib/store";

/** How long the search keeps reloading after starting the first full refresh. */
const FIRST_RUN_POLL_MS = 3 * 60_000;

type Filter = "active" | "all" | "hidden" | "gone" | "notBookedNow" | `office:${string}`;

/** The membership shown for a person and what we know about their day there. */
interface PersonInfo {
  main: Membership;
  bookings: PersonBookings;
}

function showLoginFailure(title: string, message: string) {
  showFailureToast(message, {
    title,
    message,
    primaryAction: { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() },
  });
}

export default function SearchUsers() {
  useEffect(markUsed, []);
  // A background run found the login refused: say so right away, before the live refresh answers.
  useEffect(() => {
    const message = authErrorMessage();
    if (message) showLoginFailure("Busy login expired", message);
  }, []);
  const [filter, setFilter] = useState<Filter>("active");
  const [showDetail, setShowDetail] = useState(false);
  const { data: db, isLoading, error: dbError, revalidate, mutate } = usePromise(loadDatabase);
  // Statuses depend on the clock: "Now" ends when a booking ends, and the day turns at midnight.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const today = localDate(now);
  const saved = usePromise(readSavedBookings, [today]);

  // Keep the active office live: fetch its users every time the search opens.
  const live = usePromise(refreshActiveOffice, [], {
    onData: () => {
      // It may also have saved the active office's bookings.
      reload();
    },
    onError: (error) => {
      console.error(error);
      if (error instanceof BusyAuthError || error instanceof LoginError) {
        showLoginFailure(error instanceof LoginError ? "Busy login is not valid" : "Busy login expired", error.message);
      }
    },
  });
  // The saved office, not live.data: opening a person in another office switches Busy and saves
  // it, while Raycast keeps this list open (and live.data unchanged) when the window reopens.
  const activeOffice = db?.lastActiveOffice ?? live.data?.name;
  const activeOfficeId = activeOffice ? officeByName(activeOffice)?.id : undefined;

  function reload() {
    revalidate();
    saved.revalidate();
  }

  // First run: no full refresh yet, so fetch every office once (at most once an hour, so a
  // refresh that fails completely is not repeated on every open). It runs as the Refresh Busy
  // Data command, since running that command (not code calling refreshAll) is what Raycast
  // may count as turning its background refresh on. Waits for the live refresh, which must
  // not run while the full refresh switches workspaces.
  const firstRun = useRef(false);
  const poll = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  useEffect(() => () => clearInterval(poll.current), []);
  useEffect(() => {
    if (firstRun.current || live.isLoading || live.error) return;
    if (!shouldStartFirstRefresh(hasEverRefreshed(), firstRefreshAttemptAt(), Date.now())) return;
    firstRun.current = true;
    markFirstRefreshAttempt();
    launchCommand({ name: "refresh-busy-data", type: LaunchType.UserInitiated })
      .then(() => {
        // The command runs on its own: pick up what it saves, office by office, until it is done.
        const startedAt = Date.now();
        poll.current = setInterval(() => {
          reload();
          if (hasEverRefreshed() || Date.now() - startedAt > FIRST_RUN_POLL_MS) clearInterval(poll.current);
        }, 5_000);
      })
      .catch((error) => {
        // The command is disabled: fetch here instead.
        console.error(error);
        refreshAll({ background: false }).then(reload);
      });
  }, [live.isLoading, live.error]);

  const people = useMemo(() => (db ? buildPeople(db, getOffices()) : []), [db]);
  const info = useMemo(() => {
    return new Map<string, PersonInfo>(
      people.map((p) => {
        const main = preferredMembership(p, db, activeOfficeId);
        return [p.id, { main, bookings: personBookings(saved.data, main, p.isMe, now) }];
      }),
    );
  }, [people, db, activeOfficeId, saved.data, now]);
  const visible = useMemo(() => filterPeople(people, filter, info), [people, filter, info]);
  const mine = visible.filter((p) => p.isMe);
  const others = visible.filter((p) => !p.isMe);

  async function change(run: (db: Database) => void, message: string) {
    await mutate(updateDatabase(run), { shouldRevalidateAfter: false });
    await showToast({ style: Toast.Style.Success, title: message });
  }

  // Without any saved people, a failed fetch must not look like an empty list.
  const loadError = dbError ?? live.error;
  const shared = { db, activeOffice, showDetail, setShowDetail, change, reload, people };

  return (
    <List
      isLoading={isLoading || live.isLoading || saved.isLoading}
      isShowingDetail={showDetail && visible.length > 0}
      searchBarPlaceholder="Search people in Busy…"
      searchBarAccessory={<FilterDropdown onChange={setFilter} />}
    >
      {loadError && people.length === 0 ? (
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          title="Could not load people from Busy"
          description={loadError.message}
          actions={
            <ActionPanel>
              <Action
                title="Try Again"
                icon={Icon.ArrowClockwise}
                onAction={() => {
                  live.revalidate();
                  reload();
                }}
              />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : db && !hasData(db) ? (
        <List.EmptyView
          icon={Icon.TwoPeople}
          title="No users yet"
          description="Refresh to fetch users from every office."
          actions={
            <ActionPanel>
              <RefreshAllAction onDone={reload} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView icon={Icon.MagnifyingGlass} title="Name not found" />
      )}
      {mine.length > 0 && (
        <List.Section title="Me">
          {mine.map((person) => (
            <PersonItem key={person.id} person={person} info={info.get(person.id)!} {...shared} />
          ))}
        </List.Section>
      )}
      <List.Section title="People" subtitle={String(others.length)}>
        {others.map((person) => (
          <PersonItem key={person.id} person={person} info={info.get(person.id)!} {...shared} />
        ))}
      </List.Section>
    </List>
  );
}

function filterPeople(people: Person[], filter: Filter, info: Map<string, PersonInfo>): Person[] {
  switch (filter) {
    case "active":
      return people.filter((p) => p.isVisible || p.isMe);
    case "notBookedNow":
      return people.filter((p) => {
        const bookings = info.get(p.id)?.bookings;
        return (p.isVisible || p.isMe) && bookings !== undefined && statusOf(bookings).kind === "notBooked";
      });
    case "all":
      return people;
    case "hidden":
      return people.filter((p) => p.memberships.some((m) => m.user.hidden || isAutoHidden(m.name)));
    case "gone":
      return people.filter((p) => p.memberships.every((m) => m.user.lifecycle !== "active"));
    default: {
      const office = filter.slice("office:".length);
      return people.filter((p) =>
        p.memberships.some((m) => m.office === office && m.user.lifecycle === "active" && !m.user.hidden),
      );
    }
  }
}

function FilterDropdown({ onChange }: { onChange: (f: Filter) => void }) {
  return (
    <List.Dropdown tooltip="Show" storeValue onChange={(v) => onChange(v as Filter)}>
      <List.Dropdown.Section>
        <List.Dropdown.Item title="Active" value="active" icon={Icon.Person} />
        <List.Dropdown.Item title="Everyone" value="all" icon={Icon.TwoPeople} />
        <List.Dropdown.Item title="Hidden by Me" value="hidden" icon={Icon.EyeDisabled} />
        <List.Dropdown.Item title="Inactive or Left" value="gone" icon={Icon.PersonLines} />
        <List.Dropdown.Item title="Not Booked Now" value="notBookedNow" icon={Icon.Circle} />
      </List.Dropdown.Section>
      <List.Dropdown.Section title="Office">
        {getOffices().map((o) => (
          <List.Dropdown.Item key={o.id} title={o.name} value={`office:${o.name}`} icon={Icon.Building} />
        ))}
      </List.Dropdown.Section>
    </List.Dropdown>
  );
}

interface ItemProps {
  person: Person;
  info: PersonInfo;
  db?: Database;
  people: Person[];
  activeOffice?: string;
  showDetail: boolean;
  setShowDetail: (fn: (v: boolean) => boolean) => void;
  change: (run: (db: Database) => void, message: string) => Promise<void>;
  reload: () => void;
}

function PersonItem({ person, info, db, people, activeOffice, showDetail, setShowDetail, change, reload }: ItemProps) {
  const { main, bookings } = info;
  const status = statusOf(bookings);
  const isHidden = person.memberships.every((m) => m.user.hidden || isAutoHidden(m.name));
  // Showing again only helps when an active account without the "z " prefix was hidden by you;
  // "z " accounts stay out of the Active list whatever the flag says.
  const canShowAgain = person.memberships.some(
    (m) => m.user.hidden && m.user.lifecycle === "active" && !isAutoHidden(m.name),
  );
  const isMerged = person.memberships.some((m) => db?.overrides.canonicalMappings[`${m.office}:${m.userId}`]);

  const accessories: List.Item.Accessory[] = showDetail
    ? [
        ...(status.kind === "none"
          ? []
          : [
              {
                icon: { source: Icon.CircleFilled, tintColor: STATUS_COLOR[status.kind] },
                tooltip: statusTooltip(status),
              },
            ]),
        { tag: main.office },
      ]
    : [
        ...statusAccessories(status),
        ...tagMemberships(person).map((m) => ({
          tag: {
            value: m.office,
            color:
              m.user.lifecycle !== "active"
                ? LIFECYCLE_COLOR[m.user.lifecycle]
                : m.office === activeOffice
                  ? Color.Green
                  : undefined,
          },
          tooltip: `${m.office}: user ${m.userId} · ${m.user.lifecycle}${m.user.hidden ? " · hidden" : ""}`,
        })),
        ...(isHidden ? [{ icon: Icon.EyeDisabled, tooltip: "Hidden by you" }] : []),
      ];

  return (
    <List.Item
      title={person.displayName}
      subtitle={person.previousNames.length ? `formerly ${person.previousNames.join(", ")}` : undefined}
      icon={person.isMe ? Icon.PersonCircle : Icon.Person}
      keywords={[...person.previousNames, ...person.sourceNames, ...person.memberships.map((m) => m.userId)]}
      accessories={accessories}
      detail={<PersonDetail person={person} main={main} bookings={bookings} activeOffice={activeOffice} db={db} />}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action
              title={main.office === activeOffice ? "Open in Busy" : `Switch to ${main.office} and Open`}
              icon={Icon.Calendar}
              onAction={() => openMembership(main).then(reload)}
            />
            {person.memberships.length > 1 && (
              <ActionPanel.Submenu
                title="Open in Office…"
                icon={Icon.Building}
                shortcut={Keyboard.Shortcut.Common.Open}
              >
                {person.memberships.map((m) => (
                  <Action
                    key={`${m.office}:${m.userId}`}
                    title={`${m.office} (${m.userId})`}
                    icon={m.office === activeOffice ? Icon.CheckCircle : Icon.Building}
                    onAction={() => openMembership(m).then(reload)}
                  />
                ))}
              </ActionPanel.Submenu>
            )}
            <Action.OpenInBrowser
              title="Open Without Switching Workspace"
              url={timelineUrl(main.officeId, main.userId)}
              shortcut={{ modifiers: ["opt"], key: "enter" }}
            />
            <Action
              title={showDetail ? "Hide Details" : "Show Details"}
              icon={Icon.Sidebar}
              shortcut={{ modifiers: ["cmd"], key: "d" }}
              onAction={() => setShowDetail((v) => !v)}
            />
          </ActionPanel.Section>
          <ActionPanel.Section title="Copy">
            <Action.CopyToClipboard title="Copy IDs" content={idText(main)} shortcut={Keyboard.Shortcut.Common.Copy} />
            <Action.CopyToClipboard title="Copy User ID" content={main.userId} />
            <Action.CopyToClipboard
              title="Copy Timeline URL"
              content={timelineUrl(main.officeId, main.userId)}
              shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
            />
            <Action.CopyToClipboard
              title="Copy Name"
              content={person.displayName}
              shortcut={Keyboard.Shortcut.Common.CopyName}
            />
          </ActionPanel.Section>
          <ActionPanel.Section title="Local List">
            {!person.isMe &&
              (person.isVisible ? (
                <Action
                  title="Hide from List"
                  icon={Icon.EyeDisabled}
                  shortcut={{ modifiers: ["ctrl"], key: "h" }}
                  onAction={() =>
                    change((d) => setHidden(d, person, true), `${person.displayName} is hidden (Busy is unchanged)`)
                  }
                />
              ) : canShowAgain ? (
                <Action
                  title="Show in List Again"
                  icon={Icon.Eye}
                  shortcut={{ modifiers: ["ctrl"], key: "h" }}
                  onAction={() => change((d) => setHidden(d, person, false), `${person.displayName} is shown again`)}
                />
              ) : null)}
            <Action.Push
              title="Merge with…"
              icon={Icon.Link}
              shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
              target={<MergePicker source={person} people={people} change={change} />}
            />
            {isMerged && (
              <Action
                title="Undo Merge"
                icon={Icon.Undo}
                onAction={() =>
                  change((d) => {
                    for (const m of person.memberships) delete d.overrides.canonicalMappings[`${m.office}:${m.userId}`];
                  }, "Merge undone")
                }
              />
            )}
            {person.duplicateGroupId && (
              <Action
                title="Not the Same Person"
                icon={Icon.PersonLines}
                onAction={() =>
                  change((d) => {
                    const key = matchKey(person.sourceNames[0]);
                    if (!d.overrides.ignoreNormalizedNames.includes(key)) d.overrides.ignoreNormalizedNames.push(key);
                  }, "Kept as separate people")
                }
              />
            )}
          </ActionPanel.Section>
          <ActionPanel.Section>
            <RefreshAllAction onDone={reload} />
            <Action title="Open Busy" icon={Icon.Globe} onAction={() => open("https://app.busy.no")} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function statusAccessories(status: PersonStatus): List.Item.Accessory[] {
  switch (status.kind) {
    case "booked":
      return [{ text: status.label }, { text: `until ${status.until}` }];
    case "notBooked":
      return [{ text: { value: "Not booked", color: Color.SecondaryText } }];
    case "onLeave":
      return [{ tag: { value: "On leave", color: Color.Purple } }];
    case "none":
      return [];
  }
}

function statusTooltip(status: Exclude<PersonStatus, { kind: "none" }>): string {
  if (status.kind === "booked") return `${status.label} until ${status.until}`;
  return status.kind === "notBooked" ? "Not booked" : "On leave";
}

function setHidden(db: Database, person: Person, hidden: boolean) {
  for (const m of person.memberships) {
    changeOfficeUser(db, m.office, m.userId, (u) => {
      u.hidden = hidden;
    });
  }
}

function MergePicker({ source, people, change }: { source: Person; people: Person[]; change: ItemProps["change"] }) {
  const { pop } = useNavigation();
  return (
    <List
      navigationTitle={`Merge ${source.displayName} with…`}
      searchBarPlaceholder="Find the same person in another office…"
    >
      {people
        .filter((p) => p.id !== source.id)
        .map((target) => (
          <List.Item
            key={target.id}
            title={target.displayName}
            icon={Icon.Person}
            accessories={target.memberships.map((m) => ({ tag: m.office }))}
            actions={
              <ActionPanel>
                <Action
                  title={`Merge into ${target.displayName}`}
                  icon={Icon.Link}
                  onAction={async () => {
                    const confirmed = await confirmAlert({
                      title: `Merge ${source.displayName} into ${target.displayName}?`,
                      message: "They will show as one person with both offices. You can undo this later.",
                    });
                    if (!confirmed) return;
                    await change((d) => {
                      for (const m of [...source.memberships, ...target.memberships]) {
                        d.overrides.canonicalMappings[`${m.office}:${m.userId}`] = target.id;
                      }
                    }, `Merged into ${target.displayName}`);
                    pop();
                  }}
                />
              </ActionPanel>
            }
          />
        ))}
    </List>
  );
}

function RefreshAllAction({ onDone }: { onDone: () => void }) {
  return (
    <Action
      title="Refresh All Offices"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={async () => {
        await refreshAll({ background: false });
        onDone();
      }}
    />
  );
}
