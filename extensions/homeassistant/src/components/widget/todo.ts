import { getHAWSConnection } from "@lib/common";
import { useEffect, useState } from "react";

export interface TodoItem {
  uid: string;
  summary: string;
  status: "needs_action" | "completed";
  due?: string;
  description?: string;
}

/** TodoListEntityFeature.UPDATE_TODO_ITEM */
export const TODO_FEATURE_UPDATE_ITEM = 4;

/**
 * Items of a to-do list. The subscription also reports changes which leave the entity state (the open count) untouched.
 */
export function useTodoItems(entityID: string | undefined) {
  const [items, setItems] = useState<TodoItem[]>();
  const [error, setError] = useState<unknown>();

  useEffect(() => {
    if (!entityID) {
      return;
    }
    let isCancelled = false;
    let unsubscribe: (() => Promise<void>) | undefined;
    async function subscribe() {
      try {
        const con = await getHAWSConnection();
        const unsub = await con.subscribeMessage<{ items: TodoItem[] }>((message) => setItems(message.items), {
          type: "todo/item/subscribe",
          entity_id: entityID,
        });
        if (isCancelled) {
          await unsub();
        } else {
          unsubscribe = unsub;
        }
      } catch (e) {
        setError(e);
      }
    }
    subscribe();
    return () => {
      isCancelled = true;
      unsubscribe?.();
    };
  }, [entityID]);

  return { items, error, isLoading: !!entityID && !items && !error };
}
