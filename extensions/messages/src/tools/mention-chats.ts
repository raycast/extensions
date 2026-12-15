import { loadChats, rankChats } from "../ai/chats";
import { formatLocal } from "../ai/shared";

type Input = {
  /** What the user typed after choosing the search, empty for the recent chats. */
  query: string;
};

type Item = {
  title: string;
  uri: string;
  description?: string;
  icon?: string;
};

export default async function tool(input: Input): Promise<Item[]> {
  const chats = await loadChats();
  const matches = input.query.trim() ? rankChats(chats, input.query).map((entry) => entry.chat) : chats;

  return matches.slice(0, 30).map((chat) => ({
    title: chat.name,
    uri: `messages://chat/${encodeURIComponent(chat.guid)}`,
    description: [
      chat.type === "group" ? "Group" : undefined,
      chat.unreadCount > 0 ? `${chat.unreadCount} unread` : undefined,
      chat.lastDateMs ? formatLocal(chat.lastDateMs) : undefined,
    ]
      .filter(Boolean)
      .join(" · "),
    icon: chat.type === "group" ? "person-line" : "person",
  }));
}
