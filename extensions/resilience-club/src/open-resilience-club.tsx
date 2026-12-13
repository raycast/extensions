import { Action, ActionPanel, List } from "@raycast/api";
import { useCachedPromise, withAccessToken } from "@raycast/utils";
import { fetchTaskLists } from "./api";
import { oauthService } from "./oauth";
import SignOutAction from "./sign-out-action";
import { getWebUrl } from "./urls";

const habitPages = [
  { path: "/habits", title: "Habits" },
  { path: "/habits/performance", title: "Habit Performance" },
  { path: "/habits/trophies", title: "Trophies" },
];

const taskPages = [
  { path: "/tasks/logbook", title: "Logbook" },
  { path: "/tasks/performance", title: "Task Performance" },
];

function renderPage(page: { path: string; title: string }, keywords?: string[]) {
  return (
    <List.Item
      actions={
        <ActionPanel>
          <Action.OpenInBrowser url={getWebUrl(page.path)} />
          <Action.CopyToClipboard content={getWebUrl(page.path)} title="Copy Link" />
          <ActionPanel.Section>
            <SignOutAction />
          </ActionPanel.Section>
        </ActionPanel>
      }
      key={page.path}
      keywords={keywords}
      title={page.title}
    />
  );
}

function OpenResilienceClub() {
  const { data: taskLists, isLoading } = useCachedPromise(fetchTaskLists);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search pages and task lists">
      <List.Section title="Habits">{habitPages.map((page) => renderPage(page))}</List.Section>

      <List.Section title="Tasks">
        {(taskLists ?? []).map((taskList) =>
          renderPage({ path: `/tasks/${taskList.slug}`, title: taskList.name }, [taskList.name, "tasks"]),
        )}
        {taskPages.map((page) => renderPage(page))}
      </List.Section>

      <List.Section title="Account">{renderPage({ path: "/settings", title: "Settings" })}</List.Section>
    </List>
  );
}

export default withAccessToken(oauthService)(OpenResilienceClub);
