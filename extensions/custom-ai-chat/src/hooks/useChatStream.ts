import { Clipboard, Toast, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useRef } from "react";
import { isAbortError, streamChatCompletion } from "../lib/chat-completions";
import { createMessage, findLastTurn, titleFromPrompt, toChatMessages } from "../lib/conversation";
import { getErrorMessage } from "../lib/guards";
import { markTested } from "../storage/connection-tests";
import { addTokens, markUsage } from "../storage/model-usage";
import type { ChatMessage, Conversation, MessageStatus, ModelRef } from "../types";

interface UseChatStreamParams {
  setIsSending: (value: boolean) => void;
  loadFailedRef: React.RefObject<boolean>;
  isLoadingConversations: boolean;
  patchConversation: (id: string, updater: (conversation: Conversation) => Conversation) => void;
  promoteConversation: (id: string) => void;
  appendToMessage: (conversationId: string, messageId: string, delta: string) => void;
  setMessageResult: (
    conversationId: string,
    messageId: string,
    content: string | null,
    status: MessageStatus,
    tokens?: number,
  ) => void;
  persistNow: () => Promise<void>;
  models: ModelRef[];
  modelKey: string | null;
  isModelReady: boolean;
  /** Auto-copy generated answers to the clipboard (Ask AI setting). */
  autoCopyResult: boolean;
  onSearchTextClear: () => void;
}

async function resolveReadyModel(params: {
  loadFailed: boolean;
  sending: boolean;
  isLoadingConversations: boolean;
  isModelReady: boolean;
  models: ModelRef[];
  modelKey: string | null;
}): Promise<ModelRef | undefined> {
  if (params.loadFailed) {
    await showToast({ style: Toast.Style.Failure, title: "Failed to load conversation history" });
    return undefined;
  }
  if (params.sending || params.isLoadingConversations) {
    await showToast({ style: Toast.Style.Failure, title: "A request is already in progress" });
    return undefined;
  }
  if (!params.isModelReady) {
    await showToast({ style: Toast.Style.Failure, title: "Models are still loading" });
    return undefined;
  }
  const model = params.models.find((candidate) => candidate.key === params.modelKey);
  if (!model) {
    await showToast({ style: Toast.Style.Failure, title: "No model available" });
    return undefined;
  }
  return model;
}

async function showSaveRetry(error: unknown, persistNow: () => Promise<void>) {
  let saving = false;
  const title = "Response Generated, but Not Saved";
  await showToast({
    style: Toast.Style.Failure,
    title,
    message: getErrorMessage(error),
    primaryAction: {
      title: "Retry Save",
      onAction: async (toast) => {
        if (saving) return;
        saving = true;
        toast.style = Toast.Style.Animated;
        toast.title = "Saving Conversation…";
        toast.message = undefined;
        try {
          await persistNow();
          toast.primaryAction = undefined;
          toast.style = Toast.Style.Success;
          toast.title = "Conversation Saved";
        } catch (error) {
          toast.style = Toast.Style.Failure;
          toast.title = title;
          toast.message = getErrorMessage(error);
        } finally {
          saving = false;
        }
      },
    },
  });
}

interface GenerationParams {
  conversationId: string;
  targetMessageId: string;
  model: ModelRef;
  requestMessages: ChatMessage[];
  successTitle: string;
}

/** Owns the full chat lifecycle: send, streaming updates, cancel, regenerate. */
export function useChatStream({
  setIsSending,
  loadFailedRef,
  isLoadingConversations,
  patchConversation,
  promoteConversation,
  appendToMessage,
  setMessageResult,
  persistNow,
  models,
  modelKey,
  isModelReady,
  autoCopyResult,
  onSearchTextClear,
}: UseChatStreamParams) {
  const abortRef = useRef<AbortController | null>(null);
  const sendingRef = useRef(false);

  // Abort any in-flight generation when the view unmounts (e.g. window closed).
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const runGeneration = useCallback(
    async (params: GenerationParams): Promise<boolean> => {
      const { conversationId, targetMessageId, model, requestMessages, successTitle } = params;
      const controller = new AbortController();
      abortRef.current = controller;
      sendingRef.current = true;
      setIsSending(true);
      void showToast({ style: Toast.Style.Animated, title: "Generating…" });

      let received = "";
      let usedTokens: number | undefined;
      let startedGenerating = false;
      let responseCompleted = false;
      let saved = false;

      try {
        await persistNow();
        void markUsage(model.key);
        const result = await streamChatCompletion({
          modelRef: model,
          messages: requestMessages,
          signal: controller.signal,
          onDelta: (delta) => {
            if (!startedGenerating) {
              startedGenerating = true;
              setMessageResult(conversationId, targetMessageId, null, "Generating");
            }
            received += delta;
            appendToMessage(conversationId, targetMessageId, delta);
          },
          onUsage: (tokens) => {
            // A provider may emit cumulative usage on every chunk; keep the last
            // value and record it once in finally to avoid counting it N times.
            usedTokens = tokens;
          },
        });

        if (result.incompleteReason) {
          // Keep any partial text visible, but mark it incomplete and suppress success/auto-copy.
          setMessageResult(
            conversationId,
            targetMessageId,
            received.length > 0
              ? `${received}\n\n> _Response incomplete: ${result.incompleteReason}_`
              : `> **Incomplete response**\n>\n> ${result.incompleteReason}`,
            "Request Error",
            usedTokens,
          );
          await showFailureToast(new Error(result.incompleteReason), { title: "Response incomplete" });
          return false;
        }

        if (received.length === 0) {
          setMessageResult(
            conversationId,
            targetMessageId,
            "_The model returned no content._",
            "No Content",
            usedTokens,
          );
          await showToast({ style: Toast.Style.Failure, title: "No content returned" });
          return false;
        }

        setMessageResult(conversationId, targetMessageId, null, "Done", usedTokens);
        // A successful chat response also proves the connection works — refresh its test cache.
        void markTested(model.key, true);
        responseCompleted = true;
      } catch (error) {
        if (isAbortError(error) || controller.signal.aborted) {
          setMessageResult(
            conversationId,
            targetMessageId,
            received.length === 0 ? "_Cancelled._" : null,
            "Cancelled",
            usedTokens,
          );
          await showToast({ style: Toast.Style.Success, title: "Generation cancelled" });
          return false;
        }

        const message = getErrorMessage(error);
        setMessageResult(
          conversationId,
          targetMessageId,
          received.length === 0 ? `> **Request failed**\n>\n> ${message}` : null,
          "Request Error",
          usedTokens,
        );
        await showFailureToast(error, { title: "Failed to generate response", message });
      } finally {
        sendingRef.current = false;
        setIsSending(false);
        if (abortRef.current === controller) {
          abortRef.current = null;
        }

        // Record the final usage once, after all chunks (which may carry
        // cumulative totals) have been processed.
        if (usedTokens !== undefined) {
          void addTokens(model.key, usedTokens);
        }

        try {
          await persistNow();
          saved = true;
        } catch (error) {
          if (!responseCompleted) {
            await showFailureToast(error, { title: "Failed to save conversation" });
          } else {
            await showSaveRetry(error, persistNow);
          }
        }
      }
      if (responseCompleted && saved) {
        if (autoCopyResult && received.trim()) {
          try {
            await Clipboard.copy(received);
          } catch (error) {
            await showFailureToast(error, { title: "Failed to copy response" });
          }
        }
        await showToast({ style: Toast.Style.Success, title: successTitle });
      }
      return responseCompleted;
    },
    [appendToMessage, autoCopyResult, persistNow, setMessageResult],
  );

  const send = useCallback(
    async (conversation: Conversation, prompt: string): Promise<boolean> => {
      const text = prompt.trim();

      if (!text) {
        await showToast({ style: Toast.Style.Failure, title: "Question is required" });
        return false;
      }

      const model = await resolveReadyModel({
        loadFailed: loadFailedRef.current,
        sending: sendingRef.current,
        isLoadingConversations,
        isModelReady,
        models,
        modelKey,
      });
      if (!model) {
        return false;
      }

      onSearchTextClear();

      const userMessage = createMessage("user", text);
      const assistantMessage = createMessage("assistant", "", model.modelName, "Sending");
      const requestMessages: ChatMessage[] = [
        ...toChatMessages(conversation.messages),
        { role: "user", content: text },
      ];

      patchConversation(conversation.id, (current) => ({
        ...current,
        title: current.messages.length === 0 ? titleFromPrompt(text) : current.title,
        updatedAt: Date.now(),
        messages: [...current.messages, userMessage, assistantMessage],
      }));
      promoteConversation(conversation.id);

      return runGeneration({
        conversationId: conversation.id,
        targetMessageId: assistantMessage.id,
        model,
        requestMessages,
        successTitle: "Response generated",
      });
    },
    [
      isLoadingConversations,
      isModelReady,
      modelKey,
      models,
      onSearchTextClear,
      patchConversation,
      promoteConversation,
      runGeneration,
    ],
  );

  const cancel = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const regenerate = useCallback(
    async (conversation: Conversation) => {
      const model = await resolveReadyModel({
        loadFailed: loadFailedRef.current,
        sending: sendingRef.current,
        isLoadingConversations,
        isModelReady,
        models,
        modelKey,
      });
      if (!model) {
        return;
      }

      const turn = findLastTurn(conversation.messages);
      if (!turn) {
        return;
      }

      const prompt = conversation.messages[turn.userIndex].content.trim();
      const target = conversation.messages[turn.assistantIndex];
      const previousMessages = conversation.messages.slice(0, turn.userIndex);
      const requestMessages: ChatMessage[] = [...toChatMessages(previousMessages), { role: "user", content: prompt }];

      patchConversation(conversation.id, (current) => ({
        ...current,
        updatedAt: Date.now(),
        messages: current.messages.map((message) =>
          message.id === target.id
            ? { ...message, content: "", tokens: undefined, modelName: model.modelName, status: "Sending" as const }
            : message,
        ),
      }));
      promoteConversation(conversation.id);

      await runGeneration({
        conversationId: conversation.id,
        targetMessageId: target.id,
        model,
        requestMessages,
        successTitle: "Response regenerated",
      });
    },
    [isLoadingConversations, isModelReady, modelKey, models, patchConversation, promoteConversation, runGeneration],
  );

  return { send, cancel, regenerate };
}
