import { call, focusedTab, tabText } from "../lib";

type Input = {
  /** Tab id from list-tabs. Leave empty for the tab the user is looking at. */
  tab?: string;
};

/** Read the visible text of an Ardia tab, without bringing it to the front. Use it before summarizing or answering questions about a page. */
export default async function tool(input: Input) {
  let tab: { id: string; url: string; title: string } | undefined;
  if (input.tab) {
    const tabs = await call<{ id: string; url: string; title: string }[]>("tabs.list");
    tab = tabs.find((t) => t.id === input.tab);
    if (!tab) return { message: `No open tab has the id ${input.tab}. Call list-tabs to find it.` };
  } else {
    tab = await focusedTab();
    if (!tab) return { message: "Ardia has no open tab." };
  }
  return { id: tab.id, title: tab.title, url: tab.url, text: await tabText(tab.id) };
}
