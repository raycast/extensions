import { Toast, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useRef } from "react";
import { isAbortError, streamChatCompletion } from "../lib/chat-completions";
import { createMessage, findLastTurn, titleFromPrompt, toChatMessages } from "../lib/conversation";
import { getErrorMessage } from "../lib/guards";
import type { ChatMessage, Conversation, ModelRef } from "../types";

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
    status: "streaming" | "done" | "error" | "cancelled" | "interrupted",
    tokens?: number,
  ) => void;
  persistNow: () => Promise<void>;
  models: ModelRef[];
  modelKey: string | null;
  isModelReady: boolean;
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
    await showToast({
      style: Toast.Style.Failure,
      title: "Conversation history could not be loaded",
      message: "Restart the extension before starting a new conversation.",
    });
    return undefined;
  }
  if (params.sending || params.isLoadingConversations) {
    await showToast({ style: Toast.Style.Animated, title: "A request is already in progress" });
    return undefined;
  }
  if (!params.isModelReady) {
    await showToast({ style: Toast.Style.Animated, title: "Models are still loading" });
    return undefined;
  }
  const model = params.models.find((candidate) => candidate.key === params.modelKey);
  if (!model) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No model available",
      message: "Add a model first",
    });
    return undefined;
  }
  return model;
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
    async (params: GenerationParams) => {
      const { conversationId, targetMessageId, model, requestMessages, successTitle } = params;
      const controller = new AbortController();
      abortRef.current = controller;
      sendingRef.current = true;
      setIsSending(true);
      void showToast({
        style: Toast.Style.Animated,
        title: "Generating…",
        message: "Closing the window stops generation",
      });

      let received = "";
      let usedTokens: number | undefined;

      try {
        await persistNow();
        await streamChatCompletion({
          modelRef: model,
          messages: requestMessages,
          signal: controller.signal,
          onDelta: (delta) => {
            received += delta;
            appendToMessage(conversationId, targetMessageId, delta);
          },
          onUsage: (tokens) => {
            usedTokens = tokens;
          },
        });

        if (received.length === 0) {
          setMessageResult(conversationId, targetMessageId, "_The model returned no content._", "error", usedTokens);
          await showToast({ style: Toast.Style.Failure, title: "No content returned" });
          return;
        }

        setMessageResult(conversationId, targetMessageId, null, "done", usedTokens);
        await showToast({ style: Toast.Style.Success, title: successTitle });
      } catch (error) {
        if (isAbortError(error) || controller.signal.aborted) {
          setMessageResult(
            conversationId,
            targetMessageId,
            received.length === 0 ? "_Cancelled._" : null,
            "cancelled",
            usedTokens,
          );
          await showToast({ style: Toast.Style.Success, title: "Generation cancelled" });
          return;
        }

        const message = getErrorMessage(error);
        setMessageResult(
          conversationId,
          targetMessageId,
          received.length === 0 ? `> **Request failed**\n>\n> ${message}` : null,
          "error",
          usedTokens,
        );
        await showFailureToast(error, { title: "Failed to generate response", message });
      } finally {
        sendingRef.current = false;
        setIsSending(false);
        if (abortRef.current === controller) {
          abortRef.current = null;
        }

        try {
          await persistNow();
        } catch (error) {
          await showFailureToast(error, { title: "Failed to save conversation" });
        }
      }
    },
    [appendToMessage, persistNow, setMessageResult],
  );

  const send = useCallback(
    async (conversation: Conversation, prompt: string) => {
      const text = prompt.trim();

      if (!text) {
        await showToast({ style: Toast.Style.Failure, title: "Enter a question first" });
        return;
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
        return;
      }

      onSearchTextClear();

      const userMessage = createMessage("user", text);
      const assistantMessage = createMessage("assistant", "", model.modelName, "streaming");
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

      await runGeneration({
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

  const cancel = useCallback(async () => {
    if (!abortRef.current) {
      await showToast({ style: Toast.Style.Failure, title: "No request in progress" });
      return;
    }

    abortRef.current.abort();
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
        await showToast({ style: Toast.Style.Failure, title: "No response to regenerate" });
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
            ? { ...message, content: "", tokens: undefined, modelName: model.modelName, status: "streaming" as const }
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
