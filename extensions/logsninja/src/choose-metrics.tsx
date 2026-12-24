import { Action, ActionPanel, Color, Icon, List, showToast, Toast } from "@raycast/api";
import { showFailureToast, useCachedPromise, usePromise } from "@raycast/utils";
import { useState } from "react";
import {
  ChosenMetric,
  defaultChoice,
  firstProject,
  formatValue,
  getBrowsedProject,
  getChosenMetrics,
  getOrganizations,
  getProjectsData,
  isSignedIn,
  MAX_METRICS,
  Metric,
  metricIcon,
  Organization,
  ProjectRef,
  saveBrowsedProject,
  saveChosenMetrics,
  signIn,
  signOut,
  SignedOutError,
  siteUrl,
  widgetItems,
  writeSnapshot,
} from "./lib/logsninja";

// The account's organizations and projects, null when signed out. Cached, so the list shows at once.
async function loadOrganizations(): Promise<Organization[] | null> {
  if (!(await isSignedIn())) {
    return null;
  }
  try {
    return await getOrganizations();
  } catch (error) {
    if (error instanceof SignedOutError) {
      return null;
    }
    throw error;
  }
}

// Read from storage on every open, never from a cache, so the latest choice is always the one shown.
async function loadStored(): Promise<{ chosen: ChosenMetric[] | null; browsed?: ProjectRef }> {
  const [chosen, browsed] = await Promise.all([getChosenMetrics(), getBrowsedProject()]);
  return { chosen, browsed };
}

// Failures show in the view too. A lost session shows the sign-in view instead.
function reportError(error: Error) {
  if (!(error instanceof SignedOutError)) {
    showFailureToast(error, { title: "Couldn't load LogsNinja" });
  }
}

export default function ChooseMetrics() {
  const account = useCachedPromise(loadOrganizations, [], { onError: reportError });
  const stored = usePromise(loadStored);
  const [chosenChange, setChosenChange] = useState<ChosenMetric[]>();
  const [browsedChange, setBrowsedChange] = useState<ProjectRef>();
  const organizations = account.data ?? [];

  const projectName = (projectId: string) =>
    organizations.flatMap((organization) => organization.projects).find((project) => project.id === projectId)?.name;
  const exists = (project?: ProjectRef): project is ProjectRef =>
    project !== undefined && projectName(project.projectId) !== undefined;

  const fallback = firstProject(organizations);
  // Nothing is drawn before the projects and the stored choice are known, so the default never flashes.
  const ready = Array.isArray(account.data) && stored.data !== undefined;
  // As in the widget, a choice whose projects this account can't reach (another account's, or deleted
  // projects) counts as no choice.
  const storedChosen =
    stored.data?.chosen && stored.data.chosen.length > 0 && !stored.data.chosen.some(exists)
      ? null
      : (stored.data?.chosen ?? null);
  const ownChoice = chosenChange ?? storedChosen;
  const usesDefault = ready && ownChoice === null;
  const browsed = !ready ? undefined : [browsedChange, stored.data?.browsed, ownChoice?.[0], fallback].find(exists);

  // The projects the view shows: the browsed one, and those in the widget. Cached, so they show at once.
  const needed = new Map<string, ProjectRef>();
  for (const project of [browsed, ...(ownChoice ?? []), usesDefault ? fallback : undefined]) {
    if (exists(project)) {
      needed.set(project.projectId, { orgId: project.orgId, projectId: project.projectId });
    }
  }
  const neededProjects = [...needed.values()].sort((a, b) => a.projectId.localeCompare(b.projectId));
  const projects = useCachedPromise(getProjectsData, [neededProjects], {
    execute: ready && neededProjects.length > 0,
    keepPreviousData: true,
    onError: reportError,
  });
  const projectData = projects.data ?? {};

  // Until the user chooses, the widget shows the first project's dashboard metrics.
  const chosen: ChosenMetric[] = !ready
    ? []
    : (ownChoice ??
      (fallback && projectData[fallback.projectId] ? defaultChoice(fallback, projectData[fallback.projectId]) : []));

  if (account.data === null || projects.error instanceof SignedOutError) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Person}
          title="Not signed in"
          description="Sign in to choose the metrics shown in the widget"
          actions={
            <ActionPanel>
              <Action
                title="Sign in"
                icon={Icon.Person}
                onAction={async () => {
                  await signIn();
                  account.revalidate();
                  projects.revalidate();
                }}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const metricsByProject = Object.fromEntries(Object.entries(projectData).map(([id, data]) => [id, data.metrics]));
  // Metrics deleted on LogsNinja since they were chosen, or from projects this account can't reach, are
  // dropped from the choice, and renamed projects get their new name, saved with the next change.
  const current = chosen
    .filter(
      (item) =>
        exists(item) &&
        (projectData[item.projectId] === undefined ||
          projectData[item.projectId].metrics.some((metric) => metric.id === item.metricId)),
    )
    .map((item) => ({ ...item, projectName: projectName(item.projectId) ?? item.projectName }));
  const shown = widgetItems(current, metricsByProject);
  const browsedData = browsed ? projectData[browsed.projectId] : undefined;
  const isShown = (item: ChosenMetric) =>
    current.some((other) => other.projectId === item.projectId && other.metricId === item.metricId);
  const others = (browsedData?.metrics ?? [])
    .map((metric) => ({ ...browsed!, projectName: projectName(browsed!.projectId) ?? "", metricId: metric.id, metric }))
    .filter((item) => !isShown(item));
  // Like the widget, rows name their project only when the widget mixes several.
  const severalProjects = new Set(current.map((item) => item.projectId)).size > 1;

  const isLoading = account.isLoading || stored.isLoading || projects.isLoading;
  // A failed load shows in place of the list, with a way to try again.
  const failure = account.error && !account.data ? account : projects.error && !projects.data ? projects : undefined;

  // The list and the widget change only once the choice is saved.
  async function update(next: ChosenMetric[]) {
    try {
      await saveChosenMetrics(next);
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't save the metrics" });
      return;
    }
    writeSnapshot(widgetItems(next, metricsByProject), true);
    setChosenChange(next);
  }

  async function toggle(item: ChosenMetric) {
    if (isShown(item)) {
      await update(
        current.filter((other) => !(other.projectId === item.projectId && other.metricId === item.metricId)),
      );
      return;
    }
    if (current.length >= MAX_METRICS) {
      await showToast({ style: Toast.Style.Failure, title: `The widget shows up to ${MAX_METRICS} metrics` });
      return;
    }
    const { orgId, projectId, metricId } = item;
    await update([...current, { orgId, projectId, metricId, projectName: projectName(projectId) ?? item.projectName }]);
  }

  async function move(item: ChosenMetric, offset: number) {
    const ids = [...current];
    const from = ids.findIndex((other) => other.projectId === item.projectId && other.metricId === item.metricId);
    const to = from + offset;
    if (from < 0 || to < 0 || to >= ids.length) {
      return;
    }
    [ids[from], ids[to]] = [ids[to], ids[from]];
    await update(ids);
  }

  async function browse(value: string) {
    const [orgId, projectId] = value.split(":");
    if (!browsed || (orgId === browsed.orgId && projectId === browsed.projectId)) {
      return;
    }
    try {
      await saveBrowsedProject({ orgId, projectId });
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't open the project" });
      return;
    }
    setBrowsedChange({ orgId, projectId });
  }

  function actions(item: ChosenMetric, inWidget: boolean) {
    return (
      <ActionPanel>
        <Action
          title={inWidget ? "Hide from Widget" : "Show in Widget"}
          icon={inWidget ? Icon.EyeDisabled : Icon.Eye}
          onAction={() => toggle(item)}
        />
        {inWidget && (
          <ActionPanel.Section>
            <Action
              title="Move Higher"
              icon={Icon.ArrowUp}
              shortcut={{ modifiers: ["cmd", "opt"], key: "arrowUp" }}
              onAction={() => move(item, -1)}
            />
            <Action
              title="Move Lower"
              icon={Icon.ArrowDown}
              shortcut={{ modifiers: ["cmd", "opt"], key: "arrowDown" }}
              onAction={() => move(item, 1)}
            />
          </ActionPanel.Section>
        )}
        <ActionPanel.Section>
          {browsed && browsedData && browsedData.dashboardIds.length > 0 && (
            <Action
              title={`Use ${projectName(browsed.projectId) ?? "Project"} Dashboard Metrics`}
              icon={Icon.AppWindowGrid2x2}
              onAction={() =>
                update(defaultChoice({ ...browsed, projectName: projectName(browsed.projectId) ?? "" }, browsedData))
              }
            />
          )}
          <Action.OpenInBrowser
            title="Open Metrics on LogsNinja"
            url={siteUrl(`/my/metrics?project_id=${item.projectId}`)}
          />
          <Action
            title="Sign out"
            icon={Icon.Logout}
            style={Action.Style.Destructive}
            onAction={async () => {
              await signOut();
              setChosenChange(undefined);
              setBrowsedChange(undefined);
              account.revalidate();
              stored.revalidate();
            }}
          />
        </ActionPanel.Section>
      </ActionPanel>
    );
  }

  function row(item: ChosenMetric & { metric: Metric }, position?: number) {
    const name = projectName(item.projectId) ?? item.projectName;
    const accessories: List.Item.Accessory[] =
      position === undefined
        ? [{ icon: { source: Icon.Circle, tintColor: Color.SecondaryText }, tooltip: "Not in the widget" }]
        : [
            ...(severalProjects ? [{ text: name, tooltip: "Project" }] : []),
            { tag: { value: String(position), color: Color.Purple }, tooltip: "Position in the widget" },
            { icon: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: "Shown in the widget" },
          ];
    return (
      <List.Item
        key={`${item.projectId}:${item.metricId}`}
        icon={metricIcon(item.metric)}
        title={item.metric.title}
        subtitle={formatValue(item.metric)}
        keywords={[name]}
        accessories={accessories}
        actions={actions(item, position !== undefined)}
      />
    );
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search metrics"
      searchBarAccessory={
        // Only rendered once the project is known: an empty dropdown would select the first project when
        // the projects arrive, and report it as a change.
        browsed ? (
          <List.Dropdown tooltip="Browse Project" value={`${browsed.orgId}:${browsed.projectId}`} onChange={browse}>
            {organizations.map((organization) => (
              <List.Dropdown.Section key={organization.id} title={organization.name}>
                {organization.projects.map((project) => (
                  <List.Dropdown.Item
                    key={project.id}
                    value={`${organization.id}:${project.id}`}
                    title={project.name}
                  />
                ))}
              </List.Dropdown.Section>
            ))}
          </List.Dropdown>
        ) : undefined
      }
    >
      {failure ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't load your metrics"
          description={failure.error?.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={() => failure.revalidate()} />
            </ActionPanel>
          }
        />
      ) : (
        !isLoading && (
          <List.EmptyView icon={Icon.BarChart} title="No metrics yet" description="Send a metric to see it here" />
        )
      )}
      <List.Section
        title="In the Widget"
        subtitle={
          usesDefault && fallback
            ? `${projectName(fallback.projectId)} dashboard`
            : `${current.length} of ${MAX_METRICS}`
        }
      >
        {shown.map((item, index) => row(item, index + 1))}
      </List.Section>
      <List.Section title={browsed ? `More in ${projectName(browsed.projectId)}` : "More Metrics"}>
        {others.map((item) => row(item))}
      </List.Section>
    </List>
  );
}
