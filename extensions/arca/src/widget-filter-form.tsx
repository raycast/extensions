import { useEffect, useState } from "react";
import { Action, ActionPanel, Color, Form, getPreferenceValues, Icon, popToRoot, showToast, Toast } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import {
  fetchWorkspaceFolders,
  fetchWorkspaceLabels,
  fetchWorkspaceLists,
  fetchWorkspaceStatuses,
  fetchWorkspaces,
  PRIORITY_COLOR,
  PRIORITY_ICON,
  Workspace,
} from "./shared";
import { loadWidgetFilter, setWidgetFilter, WIDGET_OPTIONS, WidgetFilter } from "./widget-filter";

type Mode = "all" | "specific";

type ListOption = {
  id: number;
  name: string;
  workspaceId: number;
  workspaceName: string;
  folderName: string | null;
};

type StatusOption = {
  id: number;
  name: string;
  workspaceId: number;
  workspaceName: string;
};

type LabelOption = {
  id: number;
  name: string;
  workspaceId: number;
  workspaceName: string;
};

const PRIORITY_OPTIONS = [
  { value: "urgent", title: "Urgent" },
  { value: "high", title: "High" },
  { value: "medium", title: "Medium" },
  { value: "low", title: "Low" },
  { value: "none", title: "No priority" },
];

type FilterOptions = {
  workspaces: Workspace[];
  lists: ListOption[];
  statuses: StatusOption[];
  labels: LabelOption[];
};

async function loadFilterOptions(apiKey: string): Promise<FilterOptions> {
  const workspaces = await fetchWorkspaces(apiKey);
  const perWorkspace = await Promise.all(
    workspaces.map(async (workspace) => {
      const [workspaceLists, workspaceFolders, workspaceStatuses, workspaceLabels] = await Promise.all([
        fetchWorkspaceLists(apiKey, workspace.id),
        fetchWorkspaceFolders(apiKey, workspace.id),
        fetchWorkspaceStatuses(apiKey, workspace.id),
        fetchWorkspaceLabels(apiKey, workspace.id),
      ]);
      const folderNames = new Map(workspaceFolders.map((folder) => [Number(folder.id), folder.name]));
      const workspaceListOptions: ListOption[] = workspaceLists.map((list) => {
        const folderId = list.folder_id != null ? Number(list.folder_id) : null;
        return {
          id: list.id,
          name: list.name,
          workspaceId: workspace.id,
          workspaceName: workspace.name,
          folderName: folderId != null ? (folderNames.get(folderId) ?? null) : null,
        };
      });
      const workspaceStatusOptions: StatusOption[] = workspaceStatuses.map((status) => ({
        id: status.id,
        name: status.name,
        workspaceId: workspace.id,
        workspaceName: workspace.name,
      }));
      const workspaceLabelOptions: LabelOption[] = workspaceLabels.map((label) => ({
        id: label.id,
        name: label.name,
        workspaceId: workspace.id,
        workspaceName: workspace.name,
      }));
      return {
        lists: workspaceListOptions,
        statuses: workspaceStatusOptions,
        labels: workspaceLabelOptions,
      };
    }),
  );
  return {
    workspaces,
    lists: perWorkspace.flatMap((workspace) => workspace.lists),
    statuses: perWorkspace.flatMap((workspace) => workspace.statuses),
    labels: perWorkspace.flatMap((workspace) => workspace.labels),
  };
}

export default function WidgetFilterForm({ widget }: { widget?: string }) {
  const { apiKey: rawApiKey } = getPreferenceValues<Preferences>();
  const apiKey = rawApiKey.trim();
  const initialWidget = WIDGET_OPTIONS.some((option) => option.name === widget)
    ? (widget as string)
    : WIDGET_OPTIONS[0].name;

  const [widgetName, setWidgetName] = useState<string>(initialWidget);
  const [workspaceMode, setWorkspaceMode] = useState<Mode>("all");
  const [selectedWorkspaceIds, setSelectedWorkspaceIds] = useState<string[]>([]);
  const [listMode, setListMode] = useState<Mode>("all");
  const [selectedListIds, setSelectedListIds] = useState<string[]>([]);
  const [statusMode, setStatusMode] = useState<Mode>("all");
  const [selectedStatusIds, setSelectedStatusIds] = useState<string[]>([]);
  const [priorityMode, setPriorityMode] = useState<Mode>("all");
  const [selectedPriorityValues, setSelectedPriorityValues] = useState<string[]>([]);
  const [labelMode, setLabelMode] = useState<Mode>("all");
  const [selectedLabelIds, setSelectedLabelIds] = useState<string[]>([]);
  const { isLoading: isDataLoading, data: optionsData } = usePromise(loadFilterOptions, [apiKey], {
    failureToastOptions: { title: "Could not load filters" },
  });
  const workspaces = optionsData?.workspaces ?? [];
  const lists = optionsData?.lists ?? [];
  const statuses = optionsData?.statuses ?? [];
  const labels = optionsData?.labels ?? [];
  const optionsLoaded = Boolean(optionsData);
  const [isFilterLoading, setIsFilterLoading] = useState(true);
  const [filterLoadError, setFilterLoadError] = useState<string | null>(null);
  const isLoading = isDataLoading || isFilterLoading;

  function applyFilter(filter: WidgetFilter) {
    setWorkspaceMode(filter.workspaces.mode);
    setSelectedWorkspaceIds(filter.workspaces.mode === "specific" ? filter.workspaces.ids.map(String) : []);
    setListMode(filter.lists.mode);
    setSelectedListIds(filter.lists.mode === "specific" ? filter.lists.ids.map(String) : []);
    setStatusMode(filter.statuses.mode);
    setSelectedStatusIds(filter.statuses.mode === "specific" ? filter.statuses.ids.map(String) : []);
    setPriorityMode(filter.priorities.mode);
    setSelectedPriorityValues(filter.priorities.mode === "specific" ? filter.priorities.values : []);
    setLabelMode(filter.labels.mode);
    setSelectedLabelIds(filter.labels.mode === "specific" ? filter.labels.ids.map(String) : []);
  }

  useEffect(() => {
    let cancelled = false;
    loadWidgetFilter(apiKey, initialWidget)
      .then((filter) => {
        if (!cancelled) {
          setWidgetName(initialWidget);
          applyFilter(filter);
          setFilterLoadError(null);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setFilterLoadError(error instanceof Error ? error.message : "Could not read saved widget filters");
          void showFailureToast(error, { title: "Could not load widget filters" });
        }
      })
      .finally(() => {
        if (!cancelled) setIsFilterLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiKey, initialWidget]);

  useEffect(() => {
    if (isLoading || !optionsLoaded) return;
    if (workspaceMode === "specific" && selectedWorkspaceIds.length === 0) return;
    const allowedWorkspaces = workspaceMode === "all" ? null : new Set(selectedWorkspaceIds);
    const isAllowed = (workspaceId: number) => allowedWorkspaces == null || allowedWorkspaces.has(String(workspaceId));

    const availableListIds = new Set(
      lists.filter((list) => isAllowed(list.workspaceId)).map((list) => String(list.id)),
    );
    const availableStatusIds = new Set(
      statuses.filter((status) => isAllowed(status.workspaceId)).map((status) => String(status.id)),
    );
    const availableLabelIds = new Set(
      labels.filter((label) => isAllowed(label.workspaceId)).map((label) => String(label.id)),
    );

    setSelectedListIds((previous) => {
      const next = previous.filter((id) => availableListIds.has(id));
      return next.length === previous.length ? previous : next;
    });
    setSelectedStatusIds((previous) => {
      const next = previous.filter((id) => availableStatusIds.has(id));
      return next.length === previous.length ? previous : next;
    });
    setSelectedLabelIds((previous) => {
      const next = previous.filter((id) => availableLabelIds.has(id));
      return next.length === previous.length ? previous : next;
    });
  }, [workspaceMode, selectedWorkspaceIds, lists, statuses, labels, isLoading, optionsLoaded]);

  async function handleWidgetChange(name: string) {
    try {
      const filter = await loadWidgetFilter(apiKey, name);
      setFilterLoadError(null);
      setWidgetName(name);
      applyFilter(filter);
    } catch (error) {
      await showFailureToast(error, { title: "Could not load widget filters" });
    }
  }

  async function handleSubmit(values: {
    widget: string;
    workspaceMode: Mode;
    workspaceIds?: string[];
    listMode: Mode;
    listIds?: string[];
    statusMode: Mode;
    statusIds?: string[];
    priorityMode: Mode;
    priorityValues?: string[];
    labelMode: Mode;
    labelIds?: string[];
  }) {
    if (filterLoadError) {
      await showFailureToast(new Error(filterLoadError), { title: "Could not save widget filters" });
      return;
    }
    if (values.workspaceMode === "specific" && (!values.workspaceIds || values.workspaceIds.length === 0)) {
      await showToast({ style: Toast.Style.Failure, title: "Select at least one workspace" });
      return;
    }
    if (values.listMode === "specific" && (!values.listIds || values.listIds.length === 0)) {
      await showToast({ style: Toast.Style.Failure, title: "Select at least one list" });
      return;
    }
    if (values.statusMode === "specific" && (!values.statusIds || values.statusIds.length === 0)) {
      await showToast({ style: Toast.Style.Failure, title: "Select at least one status" });
      return;
    }
    if (values.priorityMode === "specific" && (!values.priorityValues || values.priorityValues.length === 0)) {
      await showToast({ style: Toast.Style.Failure, title: "Select at least one priority" });
      return;
    }
    if (values.labelMode === "specific" && (!values.labelIds || values.labelIds.length === 0)) {
      await showToast({ style: Toast.Style.Failure, title: "Select at least one label" });
      return;
    }

    const filter: WidgetFilter = {
      workspaces:
        values.workspaceMode === "specific" && values.workspaceIds?.length
          ? { mode: "specific", ids: values.workspaceIds.map(Number).filter(Number.isFinite) }
          : { mode: "all" },
      lists:
        values.listMode === "specific" && values.listIds?.length
          ? { mode: "specific", ids: values.listIds.map(Number).filter(Number.isFinite) }
          : { mode: "all" },
      statuses:
        values.statusMode === "specific" && values.statusIds?.length
          ? { mode: "specific", ids: values.statusIds.map(Number).filter(Number.isFinite) }
          : { mode: "all" },
      priorities:
        values.priorityMode === "specific" && values.priorityValues?.length
          ? { mode: "specific", values: values.priorityValues }
          : { mode: "all" },
      labels:
        values.labelMode === "specific" && values.labelIds?.length
          ? { mode: "specific", ids: values.labelIds.map(Number).filter(Number.isFinite) }
          : { mode: "all" },
    };
    try {
      await setWidgetFilter(apiKey, values.widget, filter);
    } catch (error) {
      await showFailureToast(error, { title: "Could not save widget filters" });
      return;
    }

    const widgetTitle = WIDGET_OPTIONS.find((option) => option.name === values.widget)?.title ?? values.widget;
    await showToast({ style: Toast.Style.Success, title: `${widgetTitle} filters updated` });
    await popToRoot();
  }

  const allowedWorkspaces = workspaceMode === "all" ? null : new Set(selectedWorkspaceIds);
  const availableLists = lists.filter(
    (list) => allowedWorkspaces == null || allowedWorkspaces.has(String(list.workspaceId)),
  );
  const availableStatuses = statuses.filter(
    (status) => allowedWorkspaces == null || allowedWorkspaces.has(String(status.workspaceId)),
  );
  const availableLabels = labels.filter(
    (label) => allowedWorkspaces == null || allowedWorkspaces.has(String(label.workspaceId)),
  );

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Widget Filters" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description
        text={
          filterLoadError
            ? `Could not load saved widget filters: ${filterLoadError}`
            : "Choose which Arca workspaces, lists, statuses, priorities, and labels this widget shows. Each widget keeps its own selection."
        }
      />
      <Form.Dropdown id="widget" title="Widget" value={widgetName} onChange={(name) => void handleWidgetChange(name)}>
        {WIDGET_OPTIONS.map((option) => (
          <Form.Dropdown.Item key={option.name} value={option.name} title={option.title} icon={Icon.AppWindow} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown
        id="workspaceMode"
        title="Workspace Scope"
        value={workspaceMode}
        onChange={(value) => setWorkspaceMode(value as Mode)}
      >
        <Form.Dropdown.Item value="all" title="All workspaces" icon={Icon.Globe} />
        <Form.Dropdown.Item value="specific" title="Specific workspaces" icon={Icon.Building} />
      </Form.Dropdown>
      {workspaceMode === "specific" && (
        <Form.TagPicker
          id="workspaceIds"
          title="Workspaces"
          value={selectedWorkspaceIds}
          onChange={setSelectedWorkspaceIds}
          placeholder={isLoading ? "Loading workspaces…" : "Select workspaces"}
        >
          {workspaces.map((workspace) => (
            <Form.TagPicker.Item
              key={workspace.id}
              value={String(workspace.id)}
              title={workspace.name}
              icon={Icon.Building}
            />
          ))}
        </Form.TagPicker>
      )}
      <Form.Dropdown id="listMode" title="List Scope" value={listMode} onChange={(value) => setListMode(value as Mode)}>
        <Form.Dropdown.Item value="all" title="All lists" icon={Icon.BulletPoints} />
        <Form.Dropdown.Item value="specific" title="Specific lists" icon={Icon.List} />
      </Form.Dropdown>
      {listMode === "specific" && (
        <Form.TagPicker
          id="listIds"
          title="Lists"
          value={selectedListIds}
          onChange={setSelectedListIds}
          placeholder={
            isLoading ? "Loading lists…" : availableLists.length === 0 ? "Select workspaces first" : "Select lists"
          }
        >
          {availableLists.map((list) => (
            <Form.TagPicker.Item
              key={list.id}
              value={String(list.id)}
              title={`${list.workspaceName} / ${list.folderName ? `${list.folderName} / ` : ""}${list.name}`}
              icon={Icon.BulletPoints}
            />
          ))}
        </Form.TagPicker>
      )}
      <Form.Dropdown
        id="statusMode"
        title="Status Scope"
        value={statusMode}
        onChange={(value) => setStatusMode(value as Mode)}
      >
        <Form.Dropdown.Item value="all" title="All statuses" icon={Icon.Circle} />
        <Form.Dropdown.Item value="specific" title="Specific statuses" icon={Icon.CircleProgress} />
      </Form.Dropdown>
      {statusMode === "specific" && (
        <Form.TagPicker
          id="statusIds"
          title="Statuses"
          value={selectedStatusIds}
          onChange={setSelectedStatusIds}
          placeholder={
            isLoading
              ? "Loading statuses…"
              : availableStatuses.length === 0
                ? "Select workspaces first"
                : "Select statuses"
          }
        >
          {availableStatuses.map((status) => (
            <Form.TagPicker.Item
              key={status.id}
              value={String(status.id)}
              title={`${status.workspaceName} / ${status.name}`}
              icon={Icon.Circle}
            />
          ))}
        </Form.TagPicker>
      )}
      <Form.Dropdown
        id="priorityMode"
        title="Priority Scope"
        value={priorityMode}
        onChange={(value) => setPriorityMode(value as Mode)}
      >
        <Form.Dropdown.Item value="all" title="All priorities" icon={Icon.StackedBars1} />
        <Form.Dropdown.Item value="specific" title="Specific priorities" icon={Icon.StackedBars3} />
      </Form.Dropdown>
      {priorityMode === "specific" && (
        <Form.TagPicker
          id="priorityValues"
          title="Priorities"
          value={selectedPriorityValues}
          onChange={setSelectedPriorityValues}
          placeholder="Select priorities"
        >
          {PRIORITY_OPTIONS.map((option) => (
            <Form.TagPicker.Item
              key={option.value}
              value={option.value}
              title={option.title}
              icon={{
                source: PRIORITY_ICON[option.value] ?? Icon.Signal0,
                tintColor: PRIORITY_COLOR[option.value] ?? Color.SecondaryText,
              }}
            />
          ))}
        </Form.TagPicker>
      )}
      <Form.Dropdown
        id="labelMode"
        title="Label Scope"
        value={labelMode}
        onChange={(value) => setLabelMode(value as Mode)}
      >
        <Form.Dropdown.Item value="all" title="All labels" icon={Icon.Tag} />
        <Form.Dropdown.Item value="specific" title="Specific labels" icon={Icon.Tag} />
      </Form.Dropdown>
      {labelMode === "specific" && (
        <Form.TagPicker
          id="labelIds"
          title="Labels"
          value={selectedLabelIds}
          onChange={setSelectedLabelIds}
          placeholder={
            isLoading ? "Loading labels…" : availableLabels.length === 0 ? "No labels available" : "Select labels"
          }
        >
          {availableLabels.map((label) => (
            <Form.TagPicker.Item
              key={label.id}
              value={String(label.id)}
              title={`${label.workspaceName} / ${label.name}`}
              icon={Icon.Tag}
            />
          ))}
        </Form.TagPicker>
      )}
    </Form>
  );
}
