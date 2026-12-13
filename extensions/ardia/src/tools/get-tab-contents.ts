import { Tool } from "@raycast/api";
import { call, focusedTab, tabText } from "../lib";

type Input = {
  /** Tab id from list-tabs. Leave empty for the tab the user is looking at. */
  tab?: string;
};

type TabInfo = { id: string; url: string; title: string };

async function resolveTab(id?: string): Promise<TabInfo | undefined> {
  if (id) return (await call<TabInfo[]>("tabs.list")).find((t) => t.id === id);
  return focusedTab();
}

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const tab = await resolveTab(input.tab).catch(() => undefined);
  if (!tab) return undefined;
  return {
    message: "Read this tab's text and share it with the AI? A sleeping tab is woken first.",
    info: [
      { name: "Title", value: tab.title || "(untitled)" },
      { name: "URL", value: tab.url },
    ],
  };
};

/** Read the visible text of an Ardia tab, without bringing it to the front. Use it before summarizing or answering questions about a page. */
export default async function tool(input: Input) {
  const tab = await resolveTab(input.tab);
  if (!tab) {
    return {
      message: input.tab ? `No open tab has the id ${input.tab}. Call list-tabs to find it.` : "Ardia has no open tab.",
    };
  }
  return { id: tab.id, title: tab.title, url: tab.url, text: await tabText(tab.id) };
}
