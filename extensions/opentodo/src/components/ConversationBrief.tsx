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
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { getOpenTodoClient } from "../api/instance";
import {
  currentLink,
  getBrief,
  groupTitles,
  linkPersonTask,
  type Circle,
  type LinkGroup,
  type Person,
} from "../api/people";
import type { Task, Workspace } from "../api/types";
import { useClock } from "../hooks/useClock";
import { useActiveWorkspace } from "../hooks/useWorkspace";
import { scopePrefix } from "../lib/cache";
import { formatDueLabel, getLocalToday } from "../lib/dates";
import { safeText } from "../lib/e2ee";
import { contactStatus, isActiveContact, localTime } from "../lib/people";
import { getTaskWebUrl } from "../lib/urls";
import { OpenTodoErrorView } from "./OpenTodoErrorView";
import { PersonActions, methods, methodIcons } from "./PersonActions";
import { WorkspaceSwitcherAction } from "./WorkspaceSwitcherAction";

const groupIcons = {
  talk: Icon.SpeechBubble,
  waiting: Icon.Hourglass,
  about: Icon.Document,
  lent: Icon.ArrowUp,
  borrowed: Icon.ArrowDown,
};
async function loadBrief(scope: string, id: string, workspaceId: string) {
  const result = await getBrief(getOpenTodoClient(scope), id, workspaceId);
  return { ...result, scope, workspaceId };
}

export function ConversationBrief({
  scope,
  person,
  circles,
  workspaces,
  onRefresh,
}: {
  scope: string;
  person: Person;
  circles: Circle[];
  workspaces: Workspace[];
  onRefresh: () => void;
}) {
  const ws = useActiveWorkspace(workspaces, { allowAll: true });
  const workspaceId = ws.isLoaded ? ws.selectedId : "";
  const connected = scope === scopePrefix();
  const { data, error, isLoading, revalidate, mutate } = usePromise(
    loadBrief,
    [scope, person.id, workspaceId],
    {
      execute: connected && !!workspaceId,
      onError: () => {},
    },
  );
  const result =
    connected &&
    data?.scope === scope &&
    data.workspaceId === workspaceId &&
    data.person.id === person.id
      ? data
      : undefined;
  const current = result?.person ?? person;
  const now = useClock();
  const today = getLocalToday(now);
  const status = contactStatus(current, circles, today);
  const zone = localTime(current, now);
  const workspaceName = ws.isAllWorkspaces
    ? "All Workspaces"
    : safeText(ws.activeWorkspace?.name);
  const taskMap = new Map(result?.tasks.map((t) => [t.id, t]));
  const refresh = () => {
    void revalidate();
    onRefresh();
  };
  const commonActions = (
    <>
      <PersonActions
        scope={scope}
        person={current}
        refresh={refresh}
        onChange={async (request, patch) => {
          if (!result) {
            await request;
            refresh();
            return;
          }
          await mutate(request, {
            optimisticUpdate: (prev = result) => ({
              ...prev,
              person: { ...prev.person, ...patch },
            }),
            rollbackOnError: true,
          });
          onRefresh();
        }}
      />
      <WorkspaceSwitcherAction
        workspaces={workspaces}
        selectedId={ws.selectedId}
        allowAll
        onSelect={ws.setActiveWorkspace}
      />
    </>
  );
  async function unlink(task: Task, group: LinkGroup) {
    if (!result) return;
    if (
      !(await confirmAlert({
        title: "Remove Person Link?",
        message:
          group === "waiting"
            ? "This also clears the task’s waiting status. The task stays open."
            : "The task stays open in its workspace.",
        primaryAction: {
          title: "Remove Link",
          style: Alert.ActionStyle.Destructive,
        },
      }))
    )
      return;
    try {
      const latest = await currentLink(
        getOpenTodoClient(scope),
        current.id,
        task.id,
        task.task_state?.workspace_id ?? "",
      );
      if (latest !== group) {
        refresh();
        throw new Error(
          "The task’s link changed. Review it before removing it.",
        );
      }
      await mutate(
        linkPersonTask(getOpenTodoClient(scope), current.id, task.id, null),
        {
          optimisticUpdate: (prev = result) => ({
            ...prev,
            tasks: prev.tasks.filter((t) => t.id !== task.id),
          }),
          rollbackOnError: true,
        },
      );
      await showToast({
        style: Toast.Style.Success,
        title: "Person link removed",
      });
    } catch (err) {
      await showFailureToast(err, { title: "Could not remove link" });
    }
  }
  const problem = !connected
    ? new Error("OpenTodo connection changed. Reopen People.")
    : error;
  return (
    <List
      isLoading={isLoading || !ws.isLoaded}
      navigationTitle={
        connected
          ? `Conversation Brief · ${safeText(current.name)}`
          : "Conversation Brief"
      }
      searchBarPlaceholder="Filter open tasks and recent interactions…"
    >
      {problem ? (
        <OpenTodoErrorView
          error={problem}
          title="Could not load conversation"
          onRetry={refresh}
        />
      ) : !ws.isLoaded ? null : !workspaceId ? (
        <List.EmptyView title="No workspace available" />
      ) : !isActiveContact(current) ? (
        <List.EmptyView title="Contact no longer active" />
      ) : (
        <>
          <List.Section
            title={safeText(current.name)}
            subtitle={status.circles.join(" · ")}
          >
            <List.Item
              title={
                current.heard_on
                  ? `Last contact · ${formatDueLabel({ date: current.heard_on }, today)}`
                  : "No contact logged yet"
              }
              icon={{ source: Icon.PersonCircle, tintColor: Color.Blue }}
              subtitle={
                status.quiet
                  ? `Snoozed until ${formatDueLabel({ date: status.quiet })}`
                  : status.every
                    ? `Every ${status.every} days`
                    : undefined
              }
              accessories={[
                ...(status.birthday
                  ? [
                      {
                        icon: Icon.Gift,
                        text: formatDueLabel({ date: status.birthday }),
                      },
                    ]
                  : []),
                ...(zone ? [{ icon: Icon.Clock, text: zone }] : []),
              ]}
              actions={<ActionPanel>{commonActions}</ActionPanel>}
            />
          </List.Section>
          {result && taskMap.size === 0 && (
            <List.Section title="Open Tasks" subtitle={workspaceName}>
              <List.Item
                title="No linked tasks"
                icon={Icon.CheckCircle}
                actions={<ActionPanel>{commonActions}</ActionPanel>}
              />
            </List.Section>
          )}
          {result &&
            (Object.keys(groupTitles) as LinkGroup[]).map((group) => {
              const tasks = result.linked[group].flatMap(
                (id) => taskMap.get(id) ?? [],
              );
              return (
                tasks.length > 0 && (
                  <List.Section
                    key={group}
                    title={groupTitles[group]}
                    subtitle={workspaceName}
                  >
                    {tasks.map((task) => (
                      <List.Item
                        key={task.id}
                        title={safeText(task.title, "Untitled Task")}
                        icon={{
                          source: groupIcons[group],
                          tintColor:
                            group === "waiting" ? Color.Orange : Color.Green,
                        }}
                        accessories={
                          task.due ? [{ text: formatDueLabel(task.due) }] : []
                        }
                        actions={
                          <ActionPanel>
                            <Action.OpenInBrowser
                              title="Open Task in OpenTodo"
                              url={getTaskWebUrl(
                                getOpenTodoClient(scope).baseUrl,
                                task.id,
                              )}
                            />
                            {commonActions}
                            <Action
                              title="Remove Person Link"
                              icon={Icon.RemovePerson}
                              style={Action.Style.Destructive}
                              onAction={() => unlink(task, group)}
                            />
                          </ActionPanel>
                        }
                      />
                    ))}
                  </List.Section>
                )
              );
            })}
          {!!result?.history.length && (
            <List.Section title="Recent Interactions">
              {result.history.map((item, i) => (
                <List.Item
                  key={i}
                  title={safeText(item.what, methods[item.how])}
                  subtitle={item.what ? methods[item.how] : undefined}
                  icon={methodIcons[item.how]}
                  accessories={[{ text: formatDueLabel({ date: item.on }) }]}
                  actions={<ActionPanel>{commonActions}</ActionPanel>}
                />
              ))}
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}
