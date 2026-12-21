import { runAppleScript } from "@raycast/utils";
import { List, SmartList, sortByStartThenDue, Task, twoDo } from "./2do";
import { loadScopeTasks } from "./scope-counts";

export type ListGroup = { list_group_id: string; title: string; type: string };
export type MenuEntry = { key: string; title: string; command: "select_list" | "select_smart_list"; args: object };
export type MenuGroup = { title: string; entries: MenuEntry[] };
export type MenuBarData = { tasks: Task[]; inbox?: List; groups: MenuGroup[] };

// Asking whether 2Do is running doesn't launch it; any other call to 2Do would.
export async function is2DoRunning() {
  try {
    return (await runAppleScript('application "2Do" is running')) === "true";
  } catch {
    return false;
  }
}

// null when 2Do is closed, so a background refresh never reopens it.
export async function loadMenuBar(now = new Date()): Promise<MenuBarData | null> {
  if (!(await is2DoRunning())) return null;
  const [tasks, { list }, { smart_lists }, { list_groups }] = await Promise.all([
    loadScopeTasks("focus:today", now),
    twoDo<{ list: List[] }>("list_lists"),
    twoDo<{ smart_lists: SmartList[] }>("list_smart_lists"),
    twoDo<{ list_groups: ListGroup[] }>("list_list_groups"),
  ]);
  const lists = list.filter((l) => !l.archived);
  const inbox = lists.find((l) => l.title.toLowerCase() === "inbox");
  return {
    tasks: sortByStartThenDue(tasks),
    inbox,
    groups: menuGroups(
      list_groups,
      lists.filter((l) => l !== inbox),
      smart_lists,
    ),
  };
}

// 2Do's sidebar groups, in order. Smart lists don't report a group, so they all go under the
// Smart Lists group; lists in a group 2Do didn't return go under Lists. Empty groups are left out.
export function menuGroups(groups: ListGroup[], lists: List[], smartLists: SmartList[]): MenuGroup[] {
  const known = new Set(groups.map((g) => g.list_group_id));
  return groups
    .map((g) => ({
      title: g.title,
      entries:
        g.type === "smart_lists"
          ? smartLists.map((s) => ({
              key: s.collection_id,
              title: s.title,
              command: "select_smart_list" as const,
              args: { smart_list_id: s.smart_list_id },
            }))
          : lists
              .filter(
                (l) =>
                  l.list_group_id === g.list_group_id || (g.type === "all_lists" && !known.has(l.list_group_id ?? "")),
              )
              .map((l) => ({
                key: l.collection_id,
                title: l.title,
                command: "select_list" as const,
                args: { list_id: l.list_id },
              })),
    }))
    .filter((g) => g.entries.length > 0);
}

// Selecting a list or focus in 2Do doesn't bring it to the front.
export async function showIn2Do(command: string, args: object) {
  await twoDo(command, args);
  await runAppleScript('tell application "2Do" to activate');
}

export function menuBarTitle(title: string, max = 50) {
  return title.length > max ? `${title.slice(0, max - 1).trimEnd()}…` : title;
}
