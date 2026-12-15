import { call, focusedTab } from "../lib";

/** List open Ardia tabs across all profiles. The tab marked current is the page the user is looking at. */
export default async function tool(input: {
  /** Optional case-insensitive filter on title or URL */
  query?: string;
}) {
  const tabs = await call<
    {
      id: string;
      profile: string;
      url: string;
      title: string;
      pinned: string | null;
      group: string | null;
      active: boolean;
    }[]
  >("tabs.list");
  const current = (await focusedTab().catch(() => undefined))?.id;
  const q = input.query?.toLowerCase();
  return tabs
    .filter((t) => !q || t.title?.toLowerCase().includes(q) || t.url.toLowerCase().includes(q))
    .map(({ id, profile, url, title, pinned, group, active }) => ({
      id,
      profile,
      url,
      title,
      pinned,
      group,
      active,
      current: id === current,
    }));
}
