import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  LaunchType,
  List,
  Toast,
  confirmAlert,
  launchCommand,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useCallback, useMemo, useState } from "react";
import { deleteModelFromProvidersYaml, resetProvidersConfig } from "../config/providers-writer";
import { loadModelCatalog, loadModelCatalogSync } from "../config/providers";
import { useModelTesting } from "../hooks/use-model-testing";
import { groupModelsByProvider } from "../lib/model";
import { loadUsage } from "../storage/model-usage";
import type { CatalogResult, ModelRef } from "../types";
import { AddModelForm } from "./AddModelForm";
import { EditModelForm } from "./EditModelForm";
import { RenameGroupsForm } from "./RenameGroupsForm";
import { ModelActions } from "./ModelActions";
import { ModelDetail } from "./ModelDetail";
import { SetupView } from "./SetupView";

const NO_MODELS: ModelRef[] = [];

export function ModelManager({
  fromAskAI = false,
  onModelsChanged,
  navigationTitle,
}: {
  fromAskAI?: boolean;
  onModelsChanged?: () => void;
  navigationTitle?: string;
}) {
  const { push, pop } = useNavigation();
  const [syncCatalog] = useState(() => loadModelCatalogSync());
  const [selectedGroup, setSelectedGroup] = useState("__all__");
  const { data: asyncCatalog, isLoading, revalidate } = usePromise(loadModelCatalog, []);
  const { data: usage } = usePromise(loadUsage, [], { onError: () => {} });
  const catalog: CatalogResult = asyncCatalog ?? syncCatalog;
  const models = catalog.status === "ready" ? catalog.models : NO_MODELS;
  const testModels = asyncCatalog?.status === "ready" ? asyncCatalog.models : NO_MODELS;
  const { testResults, testModel, testAll, invalidate } = useModelTesting(testModels);

  const groups = useMemo(() => groupModelsByProvider(models), [models]);

  // Refresh our own catalog and tell the caller (e.g. Ask AI's MainView) so its
  // models/keys don't stay stale after a pushed ModelManager changes them.
  const handleSaved = useCallback(() => {
    void revalidate();
    onModelsChanged?.();
  }, [revalidate, onModelsChanged]);

  const openAdd = useCallback(() => {
    push(<AddModelForm onSaved={handleSaved} navigationTitle="Add Model" />);
  }, [push, handleSaved]);

  const openRename = useCallback(() => {
    const groupList = [...groups.entries()].map(([id, group]) => ({ id, name: group.name }));
    push(<RenameGroupsForm groups={groupList} onSaved={handleSaved} />);
  }, [push, groups, handleSaved]);

  const deleteModel = useCallback(
    async (model: ModelRef): Promise<boolean> => {
      const confirmed = await confirmAlert({
        title: "Delete this model?",
        message: `"${model.providerName} · ${model.modelName}" will be removed from providers.yaml. This cannot be undone.`,
        icon: Icon.Trash,
        primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
        dismissAction: { title: "Cancel", style: Alert.ActionStyle.Cancel },
      });
      if (!confirmed) {
        return false;
      }

      try {
        await deleteModelFromProvidersYaml({ providerId: model.providerId, modelId: model.modelId });
        try {
          await invalidate([model.key]);
        } catch {
          // Cache cleanup is best-effort; the model is already deleted from config.
        }
        handleSaved();
        await showToast({ style: Toast.Style.Success, title: "Model deleted" });
        return true;
      } catch (error) {
        await showFailureToast(error, { title: "Failed to delete model" });
        return false;
      }
    },
    [handleSaved, invalidate],
  );

  const openAskAI = useCallback(async () => {
    if (fromAskAI) {
      pop();
      return;
    }
    try {
      await launchCommand({ name: "ask-ai", type: LaunchType.UserInitiated });
    } catch (error) {
      await showFailureToast(error, { title: "Failed to open Ask AI" });
    }
  }, [fromAskAI, pop]);

  const openEdit = useCallback(
    (model: ModelRef) => {
      push(
        <EditModelForm
          model={model}
          onSaved={async () => {
            const updated = loadModelCatalogSync();
            const next = new Map(updated.status === "ready" ? updated.models.map((item) => [item.key, item]) : []);
            const affected = models.filter((item) => {
              const current = next.get(item.key);
              return !current || current.apiKey !== item.apiKey || current.baseUrl !== item.baseUrl;
            });
            try {
              await invalidate(affected.map((item) => item.key));
            } catch (error) {
              await showFailureToast(error, { title: "Model Saved, but Connection Status Could Not Be Cleared" });
            }
            handleSaved();
          }}
          onDelete={async () => {
            const deleted = await deleteModel(model);
            if (deleted) {
              pop();
            }
            return deleted;
          }}
        />,
      );
    },
    [push, pop, handleSaved, deleteModel, invalidate, models],
  );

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
      handleSaved();
    } catch (error) {
      await showFailureToast(error, { title: "Failed to reset config" });
    }
  }, [handleSaved]);

  if (catalog.status !== "ready" && catalog.status !== "missing" && catalog.status !== "empty") {
    return <SetupView catalog={catalog} onRetry={handleSaved} onStartOver={startOver} />;
  }

  const activeGroup = groups.has(selectedGroup) ? selectedGroup : "__all__";
  const visibleGroups = activeGroup === "__all__" ? [...groups.values()] : [groups.get(activeGroup)!];

  return (
    <List
      navigationTitle={navigationTitle}
      isLoading={isLoading}
      isShowingDetail
      searchBarPlaceholder="Search models…"
      searchBarAccessory={
        <List.Dropdown tooltip="Filter Group" value={activeGroup} onChange={setSelectedGroup}>
          <List.Dropdown.Item title="All" value="__all__" />
          {[...groups.entries()].map(([id, group]) => (
            <List.Dropdown.Item key={id} title={group.name} value={id} />
          ))}
        </List.Dropdown>
      }
    >
      {visibleGroups.map((group) => (
        <List.Section
          key={group.name}
          title={group.name}
          subtitle={`${group.models.length} model${group.models.length === 1 ? "" : "s"}`}
        >
          {group.models.map((model) => (
            <List.Item
              key={model.key}
              id={model.key}
              title={model.modelName}
              keywords={[model.modelId, model.providerName]}
              accessories={
                testResults[model.key]
                  ? [
                      {
                        icon: {
                          source: testResults[model.key].ok ? Icon.CheckCircle : Icon.XmarkCircle,
                          tintColor: testResults[model.key].ok ? Color.Green : Color.Red,
                        },
                        tooltip: testResults[model.key].ok
                          ? "Connection OK"
                          : `Connection failed: ${testResults[model.key].message}`,
                      },
                    ]
                  : undefined
              }
              detail={
                <ModelDetail
                  model={model}
                  result={testResults[model.key]}
                  usage={usage?.[model.key]}
                  configPath={catalog.path}
                />
              }
              actions={
                <ModelActions
                  onEdit={() => openEdit(model)}
                  onAdd={openAdd}
                  onDelete={() => void deleteModel(model)}
                  onTest={() => void testModel(model)}
                  onTestAll={() => void testAll()}
                  onRename={openRename}
                  onAskAI={openAskAI}
                />
              }
            />
          ))}
        </List.Section>
      ))}
      <List.EmptyView
        title="No models yet"
        description="Add a model to get started"
        actions={
          <ActionPanel>
            <Action title="Add Model" icon={Icon.Plus} shortcut={Keyboard.Shortcut.Common.New} onAction={openAdd} />
          </ActionPanel>
        }
      />
    </List>
  );
}
