// Grouping for the unread list. No Raycast imports, so it can be tested.

/**
 * One group per chat, chats with the newest message first; messages keep their order within a chat
 * (the store returns unread messages oldest first).
 */
export function groupByChat<T extends { conversationId: string; sentAt: number }>(messages: T[]): T[][] {
  const byChat = new Map<string, T[]>();
  for (const m of messages) {
    const list = byChat.get(m.conversationId);
    if (list) list.push(m);
    else byChat.set(m.conversationId, [m]);
  }
  const newest = (list: T[]) => Math.max(...list.map((m) => m.sentAt));
  return [...byChat.values()].sort((a, b) => newest(b) - newest(a));
}
