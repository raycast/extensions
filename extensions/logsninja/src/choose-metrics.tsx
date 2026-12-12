import { Action, ActionPanel, Color, Icon, List, showToast, Toast } from "@raycast/api";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import {
  ChosenMetric,
  defaultChoice,
  firstProject,
  formatValue,
  getBrowsedProject,
  getChosenMetrics,
  getOrganizations,
  getProjectData,
  isSignedIn,
  MAX_METRICS,
  Metric,
  metricIcon,
  Organization,
  ProjectData,
  ProjectRef,
  readProjectData,
  saveBrowsedProject,
  saveChosenMetrics,
  signIn,
  signOut,
  SignedOutError,
  siteUrl,
  widgetItems,
  writeProjectData,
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

export default function ChooseMetrics() {
  const account = useCachedPromise(loadOrganizations);
  const stored = usePromise(loadStored);
  const organizations = account.data ?? [];
  const [chosenChange, setChosenChange] = useState<ChosenMetric[]>();
  const [browsedChange, setBrowsedChange] = useState<ProjectRef>();
  // Metrics already fetched last time are shown at once, then refreshed once per project.
  const [projectData, setProjectData] = useState<Record<string, ProjectData>>(readProjectData);
  const [pending, setPending] = useState(0);
  const fetched = useRef(new Set<string>());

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
  const usesDefault = ready && chosenChange === undefined && storedChosen === null;
  // Until the user chooses, the widget shows the first project's dashboard metrics.
  const chosen: ChosenMetric[] = !ready
    ? []
    : (chosenChange ??
      storedChosen ??
      (fallback && projectData[fallback.projectId] ? defaultChoice(fallback, projectData[fallback.projectId]) : []));
  const browsed = !ready ? undefined : [browsedChange, stored.data?.browsed, chosen[0], fallback].find(exists);

  const needed = new Map<string, ProjectRef>();
  [browsed, ...chosen, usesDefault ? fallback : undefined].forEach((project) => {
    if (project) {
      needed.set(project.projectId, project);
    }
  });
  const neededRef = useRef(needed);
  neededRef.current = needed;
  const neededKey = [...needed.keys()].sort().join(",");

  useEffect(() => {
    for (const project of neededRef.current.values()) {
      if (fetched.current.has(project.projectId)) {
        continue;
      }
      fetched.current.add(project.projectId);
      setPending((count) => count + 1);
      getProjectData(project)
        .then((data) =>
          setProjectData((previous) => {
            const next = { ...previous, [project.projectId]: data };
            writeProjectData(next);
            return next;
          }),
        )
        // A deleted project, or one no longer shared with this account: its metrics drop out.
        .catch(() => {})
        .finally(() => setPending((count) => count - 1));
    }
  }, [neededKey]);

  if (account.data === null) {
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

  async function update(next: ChosenMetric[]) {
    setChosenChange(next);
    // Written first and synchronously, so the widget can draw the new choice the moment Root Search shows.
    writeSnapshot(widgetItems(next, metricsByProject), true);
    await saveChosenMetrics(next);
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
    setBrowsedChange({ orgId, projectId });
    await saveBrowsedProject({ orgId, projectId });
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
              setProjectData({});
              fetched.current.clear();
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
      isLoading={account.isLoading || stored.isLoading || pending > 0}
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
      <List.EmptyView icon={Icon.BarChart} title="No metrics yet" description="Send a metric to see it here" />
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
