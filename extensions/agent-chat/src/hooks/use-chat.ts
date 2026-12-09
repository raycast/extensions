import { useEffect, useState, useSyncExternalStore } from "react";
import { ChatSession } from "../lib/chat-session";

export function useChat() {
  const [session] = useState(() => new ChatSession());
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
  useEffect(() => () => session.stop(), [session]);
  return { ...snapshot, session };
}
