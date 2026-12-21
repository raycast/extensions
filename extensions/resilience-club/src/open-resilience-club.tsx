import { Action, ActionPanel, List } from "@raycast/api";
import { useCachedPromise, useFrecencySorting, withAccessToken } from "@raycast/utils";
import { fetchTaskLists } from "./api";
import { oauthService } from "./oauth";
import SignOutAction from "./sign-out-action";
import { getWebUrl } from "./urls";

interface Page {
  id: string;
  keywords?: string[];
  title: string;
}

const habitPages: Page[] = [
  { id: "/habits", title: "Habits" },
  { id: "/habits/performance", title: "Habit Performance" },
  { id: "/habits/trophies", title: "Trophies" },
];

const taskPages: Page[] = [
  { id: "/tasks/logbook", title: "Logbook" },
  { id: "/tasks/performance", title: "Task Performance" },
];

const accountPages: Page[] = [{ id: "/settings", title: "Settings" }];

function OpenResilienceClub() {
  const { data: taskLists, isLoading } = useCachedPromise(fetchTaskLists);

  const taskListPages: Page[] = (taskLists ?? []).map((taskList) => ({
    id: `/tasks/${taskList.slug}`,
    keywords: [taskList.name, "tasks"],
    title: taskList.name,
  }));

  const { data: sortedHabitPages, visitItem: visitHabitPage } = useFrecencySorting(habitPages);
  const { data: sortedTaskPages, visitItem: visitTaskPage } = useFrecencySorting([...taskListPages, ...taskPages]);

  function renderPage(page: Page, onOpen?: (page: Page) => void) {
    const url = getWebUrl(page.id);

    return (
      <List.Item
        actions={
          <ActionPanel>
            <Action.OpenInBrowser onOpen={() => onOpen?.(page)} url={url} />
            <Action.CopyToClipboard content={url} title="Copy Link" />
            <Action.CreateQuicklink
              quicklink={{ link: url, name: `Resilience Club: ${page.title}` }}
              title="Create Quicklink"
            />
            <ActionPanel.Section>
              <SignOutAction />
            </ActionPanel.Section>
          </ActionPanel>
        }
        key={page.id}
        keywords={page.keywords}
        title={page.title.toLocaleUpperCase()}
      />
    );
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search pages and task lists">
      <List.Section title="Habits">{sortedHabitPages.map((page) => renderPage(page, visitHabitPage))}</List.Section>
      <List.Section title="Tasks">{sortedTaskPages.map((page) => renderPage(page, visitTaskPage))}</List.Section>
      <List.Section title="Account">{accountPages.map((page) => renderPage(page))}</List.Section>
    </List>
  );
}

export default withAccessToken(oauthService)(OpenResilienceClub);
