import { getHAWSConnection } from "@lib/common";
import { useEffect, useState } from "react";

export interface TodoItem {
  uid: string;
  summary: string;
  status: "needs_action" | "completed";
  due?: string;
  description?: string;
}

/** TodoListEntityFeature.CREATE_TODO_ITEM */
export const TODO_FEATURE_CREATE_ITEM = 1;

/** TodoListEntityFeature.UPDATE_TODO_ITEM */
export const TODO_FEATURE_UPDATE_ITEM = 4;

/**
 * Items of a to-do list. The subscription also reports changes which leave the entity state (the open count) untouched.
 */
export function useTodoItems(entityID: string | undefined) {
  // tagged with its list, so that the items of the previous list are never shown or completed
  const [result, setResult] = useState<{ entityID: string; items?: TodoItem[]; error?: unknown }>();

  useEffect(() => {
    if (!entityID) {
      return;
    }
    const id = entityID;
    let isCancelled = false;
    let unsubscribe: (() => Promise<void>) | undefined;
    async function subscribe() {
      try {
        const con = await getHAWSConnection();
        const unsub = await con.subscribeMessage<{ items: TodoItem[] }>(
          (message) => {
            if (!isCancelled) {
              setResult({ entityID: id, items: message.items });
            }
          },
          { type: "todo/item/subscribe", entity_id: id },
        );
        if (isCancelled) {
          await unsub();
        } else {
          unsubscribe = unsub;
        }
      } catch (error) {
        if (!isCancelled) {
          setResult({ entityID: id, error });
        }
      }
    }
    subscribe();
    return () => {
      isCancelled = true;
      // fails if the connection is already gone, then there is nothing left to unsubscribe
      unsubscribe?.().catch(() => {});
    };
  }, [entityID]);

  const current = result && result.entityID === entityID ? result : undefined;
  return { items: current?.items, error: current?.error, isLoading: !!entityID && !current };
}
