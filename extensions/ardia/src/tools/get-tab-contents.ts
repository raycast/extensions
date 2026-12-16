import { Tool } from "@raycast/api";
import { call, tabText } from "../lib";

type Input = {
  /** Tab id from list-tabs. For the page the user is looking at, use the tab marked current. */
  tab: string;
};

type TabInfo = { id: string; url: string; title: string };

async function findTab(id: string): Promise<TabInfo | undefined> {
  return (await call<TabInfo[]>("tabs.list")).find((t) => t.id === id);
}

// Throws instead of returning undefined: undefined would skip the confirmation.
export const confirmation: Tool.Confirmation<Input> = async (input) => {
  if (!input.tab) throw new Error("A tab id is required. Call list-tabs to find it.");
  const tab = await findTab(input.tab);
  if (!tab) throw new Error(`No open tab has the id ${input.tab}. Call list-tabs to find it.`);
  return {
    message: "Read this tab's text and share it with the AI? A sleeping tab is woken first.",
    info: [
      { name: "Title", value: tab.title || "(untitled)" },
      { name: "URL", value: tab.url },
    ],
  };
};

/** Read the visible text of an Ardia tab by id, without bringing it to the front. Use it before summarizing or answering questions about a page. */
export default async function tool(input: Input) {
  // The id is the one that was approved; the tab is only looked up again to read its current title and URL.
  const tab = await findTab(input.tab);
  if (!tab) return { message: `No open tab has the id ${input.tab}. Call list-tabs to find it.` };
  return { id: tab.id, title: tab.title, url: tab.url, text: await tabText(tab.id) };
}
