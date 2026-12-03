import { Alert, Form, Icon, Toast, confirmAlert, showToast, useNavigation } from "@raycast/api";
import { showFailureToast, useLocalStorage, usePromise } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import { loadModelCatalog, loadModelCatalogSync } from "../config/providers";
import { deleteModelFromProvidersYaml, resetProvidersConfig } from "../config/providers-writer";
import { createConversation } from "../lib/conversation";
import type { CatalogResult } from "../types";
import { useChatStream } from "../hooks/useChatStream";
import { useConversationStore } from "../hooks/useConversationStore";
import { AddModelForm } from "./AddModelForm";
import { ConversationList } from "./ConversationList";
import { EditModelForm, type ModelLocator } from "./EditModelForm";
import { SetupView } from "./SetupView";

export function MainView({ prompt, draftValues }: { prompt: string; draftValues?: Form.Values }) {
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

  const [searchText, setSearchText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [draftDismissed, setDraftDismissed] = useState(false);
  const autoSentRef = useRef(false);
  const navigation = useNavigation();

  const clearSearchText = useCallback(() => setSearchText(""), []);
  const store = useConversationStore({
    savedConversationId,
    isLoadingSavedConversationId,
    setSavedConversationId,
    isSending,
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
    prependConversation,
    newConversation,
    deleteConversation,
  } = store;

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

  const startOver = useCallback(async () => {
    const confirmed = await confirmAlert({
      title: "Reset Configuration?",
      message: "This replaces your providers.yaml with an empty config. Existing models and API keys will be removed.",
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
      await showFailureToast(error, { title: "Failed to reset configuration" });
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

  const openAddModel = useCallback(() => {
    navigation.push(<AddModelForm onSaved={() => void revalidate()} navigationTitle="Add Model" />);
  }, [revalidate, navigation]);

  const handleModelUpdated = useCallback(
    async (locator: ModelLocator) => {
      const refreshed = await loadModelCatalog();
      if (refreshed.status !== "ready") {
        return;
      }

      const newKey =
        refreshed.models.find((model) => model.providerId === locator.providerId && model.modelId === locator.modelId)
          ?.key ?? null;
      if (newKey) {
        await setSavedModelKey(newKey);
      }
      revalidate();
    },
    [revalidate, setSavedModelKey],
  );

  const deleteModel = useCallback(async (): Promise<boolean> => {
    if (isSending) {
      void showToast({ style: Toast.Style.Animated, title: "Please wait for the current generation to finish" });
      return false;
    }

    const current = models.find((model) => model.key === modelKey);
    if (!current) {
      void showToast({ style: Toast.Style.Failure, title: "No model selected" });
      return false;
    }

    const confirmed = await confirmAlert({
      title: "Delete this model?",
      message: `"${current.providerName} · ${current.modelName}" will be removed from providers.yaml. This cannot be undone.`,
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
      return false;
    }

    try {
      await deleteModelFromProvidersYaml({
        providerId: current.providerId,
        modelId: current.modelId,
      });

      const refreshed = await loadModelCatalog();
      const nextModels = refreshed.status === "ready" ? refreshed.models : [];

      const stillExists = modelKey && nextModels.some((model) => model.key === modelKey);
      if (!stillExists) {
        const removedIndex = models.findIndex((model) => model.key === modelKey);
        const nextKey = nextModels[Math.min(removedIndex, nextModels.length - 1)]?.key ?? null;
        await setSavedModelKey(nextKey);
      }
      revalidate();

      await showToast({ style: Toast.Style.Success, title: "Model deleted" });
      return true;
    } catch (error) {
      await showFailureToast(error, { title: "Failed to delete model" });
      return false;
    }
  }, [isSending, modelKey, models, revalidate, setSavedModelKey]);

  const openEditModel = useCallback(() => {
    if (isSending) {
      void showToast({ style: Toast.Style.Animated, title: "Please wait for the current generation to finish" });
      return;
    }

    const current = models.find((model) => model.key === modelKey);
    if (!current) {
      void showToast({ style: Toast.Style.Failure, title: "No model selected" });
      return;
    }

    navigation.push(<EditModelForm model={current} onSaved={handleModelUpdated} onDelete={deleteModel} />);
  }, [deleteModel, handleModelUpdated, isSending, modelKey, models, navigation]);

  useEffect(() => {
    if (autoSentRef.current || draftValues) {
      return;
    }
    if (!prompt || !isModelReady) {
      return;
    }

    const freshConversation = createConversation();
    prependConversation(freshConversation);

    autoSentRef.current = true;
    void send(freshConversation, prompt);
  }, [draftValues, isModelReady, prependConversation, prompt, send]);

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

  return (
    <ConversationList
      conversations={conversations}
      models={models}
      modelKey={modelKey}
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
      onAddModel={openAddModel}
      onEditModel={openEditModel}
    />
  );
}
