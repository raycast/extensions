import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useState } from "react";
import { getOpenTodoClient } from "../api/instance";
import {
  currentLink,
  groupTitles,
  linkPersonTask,
  listDirectory,
  type LinkChoice,
  type Person,
} from "../api/people";
import type { Task } from "../api/types";
import { useClock } from "../hooks/useClock";
import { scopePrefix } from "../lib/cache";
import { formatDueLabel, getLocalToday } from "../lib/dates";
import { isEncryptedValue, safeText } from "../lib/e2ee";
import {
  isActiveContact,
  localTime,
  peopleForFilter,
  type Contact,
  type PeopleFilter,
} from "../lib/people";
import { commandShortcut } from "../lib/ui";
import { getPersonWebUrl } from "../lib/urls";
import { ConversationBrief } from "./ConversationBrief";
import { OpenTodoErrorView } from "./OpenTodoErrorView";
import { PersonActions } from "./PersonActions";

type LinkTarget = {
  task: Task;
  workspaceId: string;
  scope: string;
  onRefresh: () => Promise<void>;
};

export function LinkPersonAction(target: LinkTarget) {
  if (target.task.deleted_at || target.task.completed_at || !target.workspaceId)
    return null;
  return (
    <Action.Push
      title="Link to Person"
      icon={Icon.TwoPeople}
      shortcut={commandShortcut("l", "opt")}
      target={<PeopleList target={target} />}
    />
  );
}

function LinkActions({
  target,
  person,
}: {
  target: LinkTarget;
  person: Person;
}) {
  const { pop } = useNavigation();
  async function link(group: LinkChoice) {
    try {
      const readGroup = () =>
        currentLink(
          getOpenTodoClient(target.scope),
          person.id,
          target.task.id,
          target.workspaceId,
        );
      const previous = await readGroup();
      // A wait may be inferred by nickname. PUT explicitly binds this person,
      // so another contact with the same nickname won't break the link.
      if (group !== "waiting" && previous === group) {
        pop();
        await showToast({
          style: Toast.Style.Success,
          title: `Already linked under ${groupTitles[group]}`,
        });
        return;
      }
      if (group === "waiting" || previous) {
        const message =
          group === "waiting"
            ? "OpenTodo will clear any assignees, replace any existing wait and put this person’s name on the task. Members of a shared project may see it. Nobody is contacted."
            : previous === "waiting"
              ? "This clears the task’s waiting status and the date the wait began. The task stays open."
              : `This task will leave ${groupTitles[previous!]} for this person.`;
        if (
          !(await confirmAlert({
            title:
              group === "waiting"
                ? "Make This Task Wait?"
                : `Move Link to ${groupTitles[group]}?`,
            message,
            primaryAction: {
              title: group === "waiting" ? "Mark as Waiting" : "Move Link",
              style: Alert.ActionStyle.Destructive,
            },
          }))
        )
          return;
        if (previous !== (await readGroup()))
          throw new Error(
            "The link changed on another device. Refresh and try again.",
          );
      }
      await linkPersonTask(
        getOpenTodoClient(target.scope),
        person.id,
        target.task.id,
        group,
      );
      pop();
      void target.onRefresh();
      await showToast({
        style: Toast.Style.Success,
        title: `Linked under ${groupTitles[group]}`,
      });
    } catch (error) {
      await showFailureToast(error, { title: "Could not link task" });
    }
  }
  return (
    <>
      <Action
        title="Talk About"
        icon={Icon.SpeechBubble}
        onAction={() => link("talk")}
      />
      <Action
        title="About"
        icon={Icon.Document}
        onAction={() => link("about")}
      />
      <Action
        title="Waiting for"
        icon={Icon.Hourglass}
        onAction={() => link("waiting")}
      />
    </>
  );
}

async function loadPeople(scope: string) {
  const client = getOpenTodoClient(scope);
  const [directory, workspaces] = await Promise.all([
    listDirectory(client),
    client.listWorkspaces(),
  ]);
  return { ...directory, workspaces, scope };
}

function badges(contact: Contact, now: Date): List.Item.Accessory[] {
  const { quiet, birthday, overdue, person } = contact;
  if (quiet)
    return [
      { icon: Icon.Moon, text: `Until ${formatDueLabel({ date: quiet })}` },
    ];
  const result: List.Item.Accessory[] = [];
  if (birthday)
    result.push({
      tag: {
        value: `Birthday · ${formatDueLabel({ date: birthday })}`,
        color: Color.Purple,
      },
    });
  if (overdue !== null)
    result.push({
      tag: {
        value: overdue ? `${overdue}d overdue` : "Due today",
        color: Color.Orange,
      },
    });
  if (!result.length) {
    const time = localTime(person, now);
    if (time) result.push({ text: time, icon: Icon.Clock });
    if (person.heard_on)
      result.push({
        text: formatDueLabel({ date: person.heard_on }),
        tooltip: "Last contact",
      });
  }
  return result;
}

const filters = {
  all: "All People",
  touch: "Keep in Touch",
  due: "Due & Overdue",
  birthdays: "Birthdays · 30 Days",
  snoozed: "Snoozed",
};

export function PeopleList({ target }: { target?: LinkTarget }) {
  const scope = scopePrefix();
  const [filter, setFilter] = useState<PeopleFilter>("all");
  const { data, error, isLoading, revalidate, mutate } = usePromise(
    loadPeople,
    [scope],
    { onError: () => {}, execute: !target || target.scope === scope },
  );
  const directory = data?.scope === scope ? data : undefined;
  const now = useClock();
  const today = getLocalToday(now);
  const people =
    directory?.people.filter((p) => !isEncryptedValue(p.name)) ?? [];
  const contacts = peopleForFilter(
    people,
    directory?.circles ?? [],
    today,
    filter,
  );
  const problem =
    target && target.scope !== scope
      ? new Error("OpenTodo connection changed. Reopen this task.")
      : error;
  const refresh = () => void revalidate();
  const groupTitle = target
    ? "Link to Person · No Invitation or Notification"
    : filters[filter];
  return (
    <List
      isLoading={isLoading}
      navigationTitle={
        target && target.scope === scope
          ? `Link · ${safeText(target.task.title, "Untitled Task")}`
          : undefined
      }
      searchBarPlaceholder="Search by name, nickname or circle…"
      searchBarAccessory={
        target ? undefined : (
          <List.Dropdown
            tooltip="Filter People"
            value={filter}
            onChange={(value) => setFilter(value as PeopleFilter)}
          >
            {Object.entries(filters).map(([id, title]) => (
              <List.Dropdown.Item key={id} title={title} value={id} />
            ))}
          </List.Dropdown>
        )
      }
    >
      {problem ? (
        <OpenTodoErrorView
          error={problem}
          title="Could not load People"
          onRetry={refresh}
        />
      ) : !directory ? null : contacts.length === 0 ? (
        <List.EmptyView
          icon={Icon.TwoPeople}
          title={
            people.some(isActiveContact)
              ? `No matches in ${filters[filter]}`
              : directory.people.some(isActiveContact)
                ? "Open encrypted contacts in OpenTodo"
                : "No active contacts"
          }
          description={
            people.some(isActiveContact)
              ? "Choose All People to see your full list."
              : "Manage your contacts and circles in OpenTodo."
          }
          actions={
            <ActionPanel>
              <Action.OpenInBrowser
                title="Open People in OpenTodo"
                url={getPersonWebUrl(getOpenTodoClient(scope).baseUrl)}
              />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                onAction={refresh}
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section title={groupTitle} subtitle={String(contacts.length)}>
          {contacts.map((contact) => {
            const { person, circles } = contact;
            const nickname = safeText(person.nickname);
            return (
              <List.Item
                key={person.id}
                id={person.id}
                title={safeText(person.name)}
                subtitle={[nickname, circles[0]].filter(Boolean).join(" · ")}
                keywords={[nickname, ...circles]}
                accessories={badges(contact, now)}
                icon={
                  person.pinned
                    ? { source: Icon.Star, tintColor: Color.Yellow }
                    : { source: Icon.PersonCircle, tintColor: Color.Blue }
                }
                actions={
                  <ActionPanel>
                    {target ? (
                      <LinkActions target={target} person={person} />
                    ) : (
                      <>
                        <Action.Push
                          title="Conversation Brief"
                          icon={Icon.PersonLines}
                          target={
                            <ConversationBrief
                              scope={scope}
                              person={person}
                              circles={directory.circles}
                              workspaces={directory.workspaces}
                              onRefresh={refresh}
                            />
                          }
                        />
                        <PersonActions
                          person={person}
                          scope={scope}
                          refresh={refresh}
                          onChange={async (request, patch) => {
                            await mutate(request, {
                              optimisticUpdate: (prev = directory) => ({
                                ...prev,
                                people: prev.people.map((p) =>
                                  p.id === person.id ? { ...p, ...patch } : p,
                                ),
                              }),
                              rollbackOnError: true,
                            });
                          }}
                        />
                      </>
                    )}
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
