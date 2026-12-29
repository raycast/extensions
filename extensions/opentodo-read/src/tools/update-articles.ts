import { Tool } from "@raycast/api";
import { readApi } from "../connections";
import { errorMessage } from "../lib/http";
import type { Change } from "../lib/read";

type Input = {
  /** The IDs of the articles, from get-todays-five or search-articles. */
  ids: number[];
  /** read, new (unread as if never opened), later, skip, keep (in the memory), label, or unlabel. */
  change: "read" | "new" | "later" | "skip" | "keep" | "label" | "unlabel";
  /** Only for label and unlabel: the label's name. */
  label?: string;
  /** Only for later: an RFC 3339 time within a year, or someday. Default someday. */
  until?: string;
};

export const confirmation: Tool.Confirmation<Input> = async ({ ids, change, label, until }) => {
  // Titles come from the list: asking for an article itself would mark it as opened, even when the user says no.
  const { items } = await readApi().articles("show:all", "", undefined, 100);
  const names = ids.slice(0, 5).map((id) => items.find((item) => item.id === id)?.title ?? `Article ${id}`);
  return {
    message: `Change ${ids.length} article${ids.length === 1 ? "" : "s"}?`,
    info: [
      { name: "Change", value: [change, label, until].filter(Boolean).join(" ") },
      { name: "Articles", value: names.join(", ") + (ids.length > 5 ? `, and ${ids.length - 5} more` : "") },
    ],
  };
};

export default async function tool({ ids, change, label, until }: Input) {
  let body: Change;
  if (change === "label" || change === "unlabel") {
    if (!label?.trim()) throw new Error("A label is needed");
    body = { do: change, label: label.trim() };
  } else if (change === "later") body = { do: change, until: until || "someday" };
  else body = { do: change };
  const api = readApi();
  const failed: { id: number; reason: string }[] = [];
  for (const id of ids) {
    try {
      await api.change({ id }, body);
    } catch (error) {
      failed.push({ id, reason: errorMessage(error) });
    }
  }
  return { changed: ids.length - failed.length, failed };
}
