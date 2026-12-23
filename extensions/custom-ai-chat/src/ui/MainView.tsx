import { Alert, Form, Toast, confirmAlert, showToast } from "@raycast/api";
import { showFailureToast, useLocalStorage, usePromise } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import { loadModelCatalog, loadModelCatalogSync } from "../config/providers";
import { resetProvidersConfig } from "../config/providers-writer";
import { loadCommandsSync, loadCommands } from "../storage/commands";
import type { CatalogResult } from "../types";
import { useChatStream } from "../hooks/useChatStream";
import { useConnectionTests } from "../hooks/useConnectionTests";
import { useConversationStore } from "../hooks/useConversationStore";
import { AddModelForm } from "./AddModelForm";
import { ConversationDetail } from "./ConversationDetail";
import { ConversationList } from "./ConversationList";
import { SetupView } from "./SetupView";

export function MainView({ prompt, draftValues }: { prompt: string; draftValues?: Form.Values }) {
  // Synchronous snapshot for first paint; usePromise revalidates in the background.
  const [syncCommands] = useState(() => loadCommandsSync());
  const { data: asyncCommands } = usePromise(loadCommands, []);
  const askAiSettings = (asyncCommands ?? syncCommands).commands.find((c) => c.kind === "conversation");
  const defaultViewMode = askAiSettings?.defaultView ?? "last";
  const launchMode = askAiSettings?.launchMode ?? "last";
  const promptMode = askAiSettings?.promptMode ?? "new";
  const isPromptLaunch = Boolean(prompt?.trim());

  // Synchronous snapshot for the first paint; usePromise revalidates in the background.
  const [syncCatalog] = useState(() => loadModelCatalogSync());
  const { data: asyncCatalog, isLoading: isLoadingCatalog, revalidate } = usePromise(loadModelCatalog, []);
  const catalog: CatalogResult = asyncCatalog ?? syncCatalog;
  const models = catalog.status === "ready" ? catalog.models : [];

  // Saved choices via the official hook; keys match the previous LocalStorage keys.
  const {
    value: savedModelKey,
    setValue: setSavedModelKey,
    isLoading: isLoadingSavedModelKey,
  } = useLocalStorage<string | null>("byoai.selectedModelKey", null);
  const {
    value: savedConversationId,
    setValue: setSavedConversationId,
    isLoading: isLoadingSavedConversationId,
  } = useLocalStorage<string | null>("byoai.selectedConversationId", null);

  // Derive the active model: prefer the saved choice when still present, else the first model.
  const modelKey =
    savedModelKey && models.some((model) => model.key === savedModelKey) ? savedModelKey : (models[0]?.key ?? null);

  // Auto-test only the last-used model when its cached result is stale.
  const { results: connectionResults, retest: retestConnections, testOne } = useConnectionTests(models, modelKey);
  const testCurrentModel = useCallback(async () => {
    if (modelKey) {
      await testOne(modelKey);
    }
  }, [modelKey, testOne]);

  const {
    value: savedView,
    setValue: setSavedView,
    isLoading: isLoadingView,
  } = useLocalStorage<"list" | "detail">("byoai.viewMode", "list");

  const [searchText, setSearchText] = useState("");
  const [view, setView] = useState<"list" | "detail">(defaultViewMode === "detail" ? "detail" : "list");
  const viewInitializedRef = useRef(defaultViewMode !== "last");

  // "Last used" mode: adopt the stored view once its async load completes.
  useEffect(() => {
    if (defaultViewMode === "last" && !isLoadingView && !viewInitializedRef.current) {
      setView(savedView ?? "list");
      viewInitializedRef.current = true;
    }
  }, [defaultViewMode, savedView, isLoadingView]);
  const [isSending, setIsSending] = useState(false);
  const [draftDismissed, setDraftDismissed] = useState(false);
  const autoSentRef = useRef(false);
  const cancelRef = useRef<() => void>(() => undefined);

  const clearSearchText = useCallback(() => setSearchText(""), []);
  const store = useConversationStore({
    savedConversationId,
    isLoadingSavedConversationId,
    setSavedConversationId,
    launchMode,
    promptLaunchMode: promptMode,
    isPromptLaunch,
    isSending,
    cancelRef,
    onSearchTextClear: clearSearchText,
  });
  const {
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
    newConversation,
    deleteConversation,
  } = store;

  // Snapshots for the launch effect: avoids re-running it on every streaming update.
  const conversationsSnapshotRef = useRef(conversations);
  conversationsSnapshotRef.current = conversations;
  const selectedIdSnapshotRef = useRef(selectedId);
  selectedIdSnapshotRef.current = selectedId;

  const selectedConversation = conversations.find((conversation) => conversation.id === selectedId);
  const toggleView = useCallback(() => {
    setView((current) => {
      const next = current === "list" ? "detail" : "list";
      void setSavedView(next);
      return next;
    });
  }, [setSavedView]);

  const isModelReady =
    !isLoadingCatalog && !isLoadingSavedModelKey && !isLoadingConversations && models.length > 0 && modelKey !== null;

  const { send, cancel, regenerate } = useChatStream({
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
    onSearchTextClear: clearSearchText,
  });
  cancelRef.current = cancel;

  const startOver = useCallback(async () => {
    const confirmed = await confirmAlert({
      title: "Reset Configuration?",
      message:
        "Your providers.yaml has an invalid structure. Reset restores the default empty config; existing models and API keys will be removed.",
      primaryAction: { title: "Reset", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) {
      return;
    }

    try {
      await resetProvidersConfig();
      await showToast({ style: Toast.Style.Success, title: "Configuration reset" });
      revalidate();
    } catch (error) {
      await showFailureToast(error, { title: "Failed to reset config" });
    }
  }, [revalidate]);

  const handleModelChange = useCallback(
    (value: string) => {
      void setSavedModelKey(value);
    },
    [setSavedModelKey],
  );

  const handleSelectionChange = useCallback(
    (id: string) => {
      selectConversation(id);
    },
    [selectConversation],
  );

  useEffect(() => {
    if (autoSentRef.current || draftValues) {
      return;
    }
    // The load effect prepares the target (creating and selecting a fresh one
    // for a "new" prompt launch). Wait for it before sending.
    if (isLoadingConversations) {
      return;
    }
    if (!prompt || !isModelReady) {
      return;
    }

    // The load effect already prepared the target: for "new" it created and
    // selected a fresh conversation; for "last" it selected the stored one.
    // Send into the current selection — no prepend here, so Raycast's internal
    // highlight (captured at first render) never has to follow a new row.
    const target = conversationsSnapshotRef.current.find(
      (conversation) => conversation.id === selectedIdSnapshotRef.current,
    );
    if (!target) {
      return;
    }
    autoSentRef.current = true;
    void send(target, prompt);
  }, [draftValues, isModelReady, isLoadingConversations, prompt, send]);

  if (draftValues && !draftDismissed) {
    return (
      <AddModelForm
        onSaved={() => void revalidate()}
        onDone={() => setDraftDismissed(true)}
        initialValues={draftValues}
        enableDrafts
      />
    );
  }

  if (catalog.status === "missing" || catalog.status === "empty") {
    return <AddModelForm onSaved={() => void revalidate()} onDone={() => undefined} enableDrafts />;
  }

  if (catalog.status !== "ready" || models.length === 0) {
    return <SetupView catalog={catalog} onRetry={() => void revalidate()} onStartOver={() => void startOver()} />;
  }

  // Wait until history loading finishes before mounting the List. Raycast
  // captures its internal highlight on List's first render; mounting early with
  // the sync snapshot makes it latch onto the old row, which it never leaves
  // even after selectedItemId changes. Returning null here delays that first
  // render until selectedId already points at the prompt-launch conversation.
  if (isLoadingConversations) {
    return null;
  }

  // "Last used" mode: wait until the stored view is applied before choosing which view to render.
  if (defaultViewMode === "last" && !viewInitializedRef.current) {
    return null;
  }

  if (view === "detail" && selectedConversation) {
    return (
      <ConversationDetail
        conversation={selectedConversation}
        isSending={isSending}
        onSend={send}
        onCancel={cancel}
        onRegenerate={regenerate}
        onNewConversation={() => void newConversation()}
        onDeleteConversation={(conversation) => void deleteConversation(conversation)}
        onToggleView={toggleView}
        onRetestConnections={retestConnections}
        onTestCurrentModel={testCurrentModel}
        onModelsChanged={() => void revalidate()}
      />
    );
  }

  return (
    <ConversationList
      conversations={conversations}
      models={models}
      modelKey={modelKey}
      connectionResults={connectionResults}
      selectedId={selectedId}
      searchText={searchText}
      isSending={isSending}
      isLoading={isLoadingConversations}
      onSearchTextChange={setSearchText}
      onSelectionChange={handleSelectionChange}
      onModelChange={handleModelChange}
      onSend={send}
      onCancel={cancel}
      onRegenerate={regenerate}
      onNewConversation={newConversation}
      onDeleteConversation={deleteConversation}
      onToggleView={toggleView}
      onRetestConnections={retestConnections}
      onTestCurrentModel={testCurrentModel}
      onModelsChanged={() => void revalidate()}
    />
  );
}
