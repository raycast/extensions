import { Alert, Icon, Toast, confirmAlert, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  createConversation,
  hasStreamingMessages,
  repairInterruptedMessages,
  sortConversations,
} from "../lib/conversation";
import { loadConversations, loadConversationsSync, saveConversations } from "../storage/conversations";
import type { Conversation, MessageStatus } from "../types";

interface UseConversationStoreParams {
  savedConversationId: string | null | undefined;
  isLoadingSavedConversationId: boolean;
  setSavedConversationId: (value: string | null) => Promise<void>;
  launchMode: "last" | "new";
  isPromptLaunch: boolean;
  isSending: boolean;
  cancelRef: React.RefObject<() => void>;
  onSearchTextClear: () => void;
}

/**
 * Owns conversation state and every mutation of it: load, persist (debounced and
 * immediate), CRUD, and message-level updates used by the chat stream.
 * Cross-cutting inputs (saved selection, sending guard, UI callback) are injected
 * so this hook stays independent of model/chat state.
 */
export function useConversationStore({
  savedConversationId,
  isLoadingSavedConversationId,
  setSavedConversationId,
  launchMode,
  isPromptLaunch,
  isSending,
  cancelRef,
  onSearchTextClear,
}: UseConversationStoreParams) {
  const [conversations, setConversations] = useState<Conversation[]>(() => {
    try {
      const repaired = repairInterruptedMessages(loadConversationsSync());
      return repaired.length > 0 ? sortConversations(repaired) : [createConversation()];
    } catch {
      return [createConversation()];
    }
  });
  const [selectedId, setSelectedId] = useState(() => conversations[0]?.id ?? "");
  const [isLoadingConversations, setIsLoadingConversations] = useState(true);
  const loadFailedRef = useRef(false);
  const conversationsRef = useRef<Conversation[]>(conversations);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Capture the loaded saved id once so later switches don't re-run the load effect.
  const savedConversationIdRef = useRef(savedConversationId);
  savedConversationIdRef.current = savedConversationId;
  const loadedOnceRef = useRef(false);
  // Raycast's List emits a corrective onSelectionChange with the previously
  // selected id after items are inserted during launch auto-send. Ignore those
  // stale events briefly so the detail pane stays on the conversation we just
  // created and sent into.
  const launchSelectionGuardRef = useRef<{ id: string; at: number } | null>(null);

  const schedulePersist = useCallback(() => {
    if (loadFailedRef.current) {
      return;
    }
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }

    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      if (loadFailedRef.current) {
        return;
      }
      const snapshot = conversationsRef.current;
      if (snapshot.length === 0) {
        return;
      }

      void saveConversations(snapshot).catch((error: unknown) => {
        void showFailureToast(error, { title: "Failed to save conversation" });
      });
    }, 200);
  }, []);

  const persistNow = useCallback(async () => {
    if (loadFailedRef.current) {
      return;
    }
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    const snapshot = conversationsRef.current;
    if (snapshot.length === 0) {
      return;
    }

    await saveConversations(snapshot);
  }, []);

  useEffect(() => {
    // isLoadingSavedConversationId flips false→true→false on every setValue.
    // Load conversations exactly once; otherwise a selection change re-loads from
    // disk and races with the queued save, resurrecting an older list.
    if (isLoadingSavedConversationId || loadedOnceRef.current) {
      return;
    }
    let cancelled = false;

    void (async () => {
      try {
        const storedConversations = await loadConversations();
        const storedSelectedId = savedConversationIdRef.current;
        const hasRepairs = hasStreamingMessages(storedConversations);
        const repaired = hasRepairs ? repairInterruptedMessages(storedConversations) : storedConversations;
        const loadedConversations = repaired.length > 0 ? sortConversations(repaired) : [createConversation()];

        // A prompt launch with "new" mode is handled by the auto-send effect after
        // the List has rendered — creating it here races with Raycast's selection
        // sync and leaves the detail pane pointing at a stale conversation.
        // Here we only handle a plain (no prompt) "new" launch.
        const wantsNew = !isPromptLaunch && launchMode === "new";
        if (wantsNew) {
          // When there's no history, loadedConversations already contains a fresh
          // placeholder — reuse it instead of creating a second empty row.
          const fresh =
            loadedConversations.find((conversation) => conversation.messages.length === 0) ?? createConversation();
          const nextConversations = [fresh, ...loadedConversations.filter((item) => item.id !== fresh.id)];
          if (!cancelled) {
            conversationsRef.current = nextConversations;
            setConversations(nextConversations);
            setSelectedId(fresh.id);
            void setSavedConversationId(fresh.id);
            if (hasRepairs) {
              void saveConversations(nextConversations).catch(() => undefined);
            }
          }
        } else {
          const nextSelectedId =
            loadedConversations.find((conversation) => conversation.id === storedSelectedId)?.id ??
            loadedConversations[0].id;
          if (!cancelled) {
            conversationsRef.current = loadedConversations;
            setConversations(loadedConversations);
            setSelectedId(nextSelectedId);
            if (hasRepairs) {
              void saveConversations(loadedConversations).catch(() => undefined);
            }
          }
        }
      } catch (error) {
        const fallback = [createConversation()];

        if (!cancelled) {
          loadFailedRef.current = true;
          conversationsRef.current = fallback;
          setConversations(fallback);
          setSelectedId(fallback[0].id);
          await showFailureToast(error, { title: "Failed to load conversation history" });
        }
      } finally {
        if (!cancelled) {
          // Only a completed load marks this done and releases the sending lock.
          // A cancelled load leaves loadedOnceRef false so the effect can retry
          // once isLoadingSavedConversationId settles, and keeps the lock held.
          loadedOnceRef.current = true;
          setIsLoadingConversations(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isLoadingSavedConversationId]);

  const patchConversation = useCallback(
    (id: string, updater: (conversation: Conversation) => Conversation) => {
      const next = conversationsRef.current.map((conversation) =>
        conversation.id === id ? updater(conversation) : conversation,
      );
      conversationsRef.current = next;
      setConversations(next);
      schedulePersist();
    },
    [schedulePersist],
  );

  const promoteConversation = useCallback((id: string) => {
    const current = conversationsRef.current;
    const target = current.find((conversation) => conversation.id === id);
    if (!target) {
      return;
    }
    const next = [target, ...current.filter((conversation) => conversation.id !== id)];
    conversationsRef.current = next;
    setConversations(next);
  }, []);

  const appendToMessage = useCallback(
    (conversationId: string, messageId: string, delta: string) => {
      patchConversation(conversationId, (conversation) => ({
        ...conversation,
        updatedAt: Date.now(),
        messages: conversation.messages.map((message) =>
          message.id === messageId ? { ...message, content: message.content + delta } : message,
        ),
      }));
    },
    [patchConversation],
  );

  const setMessageResult = useCallback(
    (conversationId: string, messageId: string, content: string | null, status: MessageStatus, tokens?: number) => {
      patchConversation(conversationId, (conversation) => ({
        ...conversation,
        updatedAt: Date.now(),
        messages: conversation.messages.map((message) =>
          message.id === messageId
            ? {
                ...message,
                content: content ?? message.content,
                status,
                tokens: tokens ?? message.tokens,
              }
            : message,
        ),
      }));
    },
    [patchConversation],
  );

  const selectConversation = useCallback(
    (id: string) => {
      setSelectedId(id);
      void setSavedConversationId(id);
    },
    [setSavedConversationId],
  );

  /** Prepend a ready-made conversation and select it (used by launch-time auto-send). */
  const prependConversation = useCallback(
    (conversation: Conversation) => {
      // Drop any existing copy first so reusing the load-time placeholder moves
      // it to the top instead of leaving a duplicate empty row behind.
      const next = [conversation, ...conversationsRef.current.filter((item) => item.id !== conversation.id)];
      conversationsRef.current = next;
      setConversations(next);
      // Arm the guard with the new id; Raycast will briefly emit a stale
      // onSelectionChange for the old row after the list updates.
      launchSelectionGuardRef.current = { id: conversation.id, at: Date.now() };
      setSelectedId(conversation.id);
      void setSavedConversationId(conversation.id);
    },
    [setSavedConversationId],
  );

  /** Selection handler for the List; drops the stale event Raycast emits after a launch insert. */
  const selectFromList = useCallback(
    (id: string) => {
      const guard = launchSelectionGuardRef.current;
      if (guard && guard.id !== id && Date.now() - guard.at < 1000) {
        return;
      }
      launchSelectionGuardRef.current = null;
      selectConversation(id);
    },
    [selectConversation],
  );

  const newConversation = useCallback(async () => {
    if (isSending) {
      await showToast({ style: Toast.Style.Failure, title: "Please wait for the current generation to finish" });
      return;
    }

    const existingEmpty = conversationsRef.current.find((conversation) => conversation.messages.length === 0);
    if (existingEmpty) {
      selectConversation(existingEmpty.id);
      onSearchTextClear();
      await showToast({ style: Toast.Style.Success, title: "Conversation created" });
      return;
    }

    const created = createConversation();
    const next = [created, ...conversationsRef.current];
    conversationsRef.current = next;
    setConversations(next);
    selectConversation(created.id);
    onSearchTextClear();
    await showToast({ style: Toast.Style.Success, title: "Conversation created" });

    try {
      await persistNow();
    } catch (error) {
      await showFailureToast(error, { title: "Failed to save conversation" });
    }
  }, [isSending, onSearchTextClear, persistNow, selectConversation]);

  const deleteConversation = useCallback(
    async (conversation: Conversation) => {
      const current = conversationsRef.current;
      const index = current.findIndex((candidate) => candidate.id === conversation.id);
      if (index < 0) {
        return;
      }

      const confirmed = await confirmAlert({
        title: "Delete this conversation?",
        message: isSending
          ? "Generation will be stopped. This conversation and all its messages will be permanently deleted. This cannot be undone."
          : "This conversation and all its messages will be permanently deleted. This cannot be undone.",
        icon: Icon.Trash,
        primaryAction: {
          title: "Delete",
          style: Alert.ActionStyle.Destructive,
        },
        dismissAction: {
          title: "Cancel",
          style: Alert.ActionStyle.Cancel,
        },
      });
      if (!confirmed) {
        return;
      }

      if (isSending) {
        cancelRef.current?.();
      }

      // Re-read after the dialog: streaming may have replaced conversation
      // objects while the confirmation was open. Using the stale `current`
      // would restore earlier copies and drop text received during that time.
      const latest = conversationsRef.current;
      let next = latest.filter((candidate) => candidate.id !== conversation.id);
      if (next.length === 0) {
        next = [createConversation()];
      }

      let nextSelectedId = selectedId;
      if (selectedId === conversation.id) {
        const latestIndex = latest.findIndex((candidate) => candidate.id === conversation.id);
        const neighbour = latest[latestIndex + 1] ?? latest[latestIndex - 1] ?? next[0];
        nextSelectedId = next.find((candidate) => candidate.id === neighbour.id)?.id ?? next[0].id;
      }

      conversationsRef.current = next;
      setConversations(next);
      selectConversation(nextSelectedId);
      onSearchTextClear();

      try {
        await persistNow();
        await showToast({ style: Toast.Style.Success, title: "Conversation deleted" });
      } catch (error) {
        await showFailureToast(error, { title: "Failed to save conversation" });
      }
    },
    [isSending, cancelRef, onSearchTextClear, persistNow, selectConversation, selectedId],
  );

  return {
    conversations,
    selectedId,
    isLoadingConversations,
    loadFailedRef,
    persistNow,
    patchConversation,
    promoteConversation,
    appendToMessage,
    setMessageResult,
    selectConversation,
    selectFromList,
    prependConversation,
    newConversation,
    deleteConversation,
  };
}
