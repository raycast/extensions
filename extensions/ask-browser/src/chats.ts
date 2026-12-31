import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const root = join(homedir(), "Library/Application Support/AskBrowser");
type Chat = { id: number; title: string; created: number; archived?: boolean; messages: [boolean, string][] };
type Index = {
  store: { chats: [number, number][] };
  left_sidebar: {
    chat_spaces: Record<number, number>;
    chat_times: Record<number, number>;
    pinned_chats?: number[];
  };
};
type Change = { set?: [string[], unknown]; splice?: [string[], number, number, unknown[]] };

export function applyChatChanges(state: Index, changes: Change[]) {
  for (const change of changes) {
    if (change.splice) {
      const [path, start, count, items] = change.splice;
      if (path.join(".") === "store.chats") {
        state.store.chats.splice(start, count, ...items as [number, number][]);
      } else if (path.join(".") === "left_sidebar.pinned_chats") {
        (state.left_sidebar.pinned_chats ??= []).splice(start, count, ...items as number[]);
      }
    }
    if (!change.set) continue;
    const [[area, key, id, field], value] = change.set;
    if (area === "store" && key === "chats") {
      if (id === undefined) state.store.chats = value as [number, number][];
      else if (field === undefined) state.store.chats[Number(id)] = value as [number, number];
      else if (field === "1" && state.store.chats[Number(id)]) state.store.chats[Number(id)][1] = Number(value);
    }
    if (area !== "left_sidebar") continue;
    if (key === "chat_spaces" || key === "chat_times") {
      if (id === undefined) state.left_sidebar[key] = value as Record<number, number>;
      else state.left_sidebar[key][Number(id)] = Number(value);
    }
    if (key === "pinned_chats" && Array.isArray(value)) state.left_sidebar.pinned_chats = value;
  }
}

export async function readChats(state: Index, space: number, directory = root, summaryLimit?: number) {
  try {
    const recent = JSON.parse(await readFile(join(directory, "app-recent.json"), "utf8"));
    applyChatChanges(state, recent.changes);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const sidebar = state.left_sidebar;
  const chats: (Pick<Chat, "id" | "messages" | "title"> & { pinned: boolean; updated: number })[] = [];
  const entries = [...new Map(state.store.chats)];
  // Read undated records first since their creation time is only available on disk.
  const time = (id: number) => sidebar.chat_times[id] ?? Infinity;
  if (summaryLimit) entries.sort(([a], [b]) => time(b) - time(a));
  for (const [id, revision] of entries) {
    if (summaryLimit && chats.length >= summaryLimit && time(id) <= chats[summaryLimit - 1].updated) break;
    if (sidebar.chat_spaces[id] !== space || !Number.isSafeInteger(id) || !Number.isSafeInteger(revision)) continue;
    const path = join(directory, "app-store", `chat-${id}.${revision}.json`);
    try {
      const chat: Chat = JSON.parse(await readFile(path, "utf8"));
      if (chat.id !== id || chat.archived) continue;
      const messages = summaryLimit ? [] : chat.messages.filter(m => typeof m[1] === "string" && m[1].trim());
      chats.push({
        id, messages, title: chat.title || messages[0]?.[1].slice(0, 80) || "Untitled Chat",
        pinned: sidebar.pinned_chats?.includes(id) ?? false,
        updated: sidebar.chat_times[id] ?? chat.created,
      });
      if (summaryLimit) {
        chats.sort((a, b) => b.updated - a.updated);
        if (chats.length > summaryLimit) chats.pop();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  if (summaryLimit) return chats;
  return chats.sort((a, b) => b.updated - a.updated);
}
