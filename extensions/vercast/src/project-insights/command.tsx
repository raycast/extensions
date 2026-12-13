import { Action, ActionPanel, Icon, Keyboard, List, showToast, Toast, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ReactNode, useState } from "react";
import type { Team } from "../types";
import useVercel from "../hooks/use-vercel-info";
import { listProjects } from "./api";
import { readSelection, saveSelection } from "./selection";
import { Feature, FEATURES, PERIODS, Period, ProjectSelection, dashboardUrl } from "./types";

export type FeatureViewProps = {
  selection: ProjectSelection;
  changeProject: () => void;
  changePeriod: (period: Period) => Promise<void>;
};
export function ProjectFeatureCommand({
  feature,
  children,
}: {
  feature: Feature;
  children: (props: FeatureViewProps) => ReactNode;
}) {
  const { push } = useNavigation();
  const { data: saved, revalidate } = usePromise(readSelection, [feature], {
    onError: () => {
      /* A new project selection replaces invalid saved settings. */
    },
  });
  async function select(selection: ProjectSelection) {
    push(<SelectedProjectView initialSelection={selection}>{children}</SelectedProjectView>);
  }
  return <ProjectPicker feature={feature} savedSelection={saved} onSelect={select} onWidgetSaved={revalidate} />;
}
function SelectedProjectView({
  initialSelection,
  children,
}: {
  initialSelection: ProjectSelection;
  children: (props: FeatureViewProps) => ReactNode;
}) {
  const { pop } = useNavigation();
  const [selection, setSelection] = useState(initialSelection);
  return children({
    selection,
    changeProject: pop,
    changePeriod: async (period) => {
      setSelection((current) => ({ ...current, period }));
    },
  });
}

function ProjectPicker({
  feature,
  savedSelection,
  onSelect,
  onWidgetSaved,
}: {
  feature: Feature;
  savedSelection?: ProjectSelection;
  onSelect: (selection: ProjectSelection) => Promise<void>;
  onWidgetSaved: () => Promise<unknown>;
}) {
  const { selectedTeam, teams, user, updateSelectedTeam } = useVercel();
  const { data, isLoading, error, revalidate } = usePromise(
    async (teamId?: string) => ({ teamId, projects: await listProjects(teamId) }),
    [selectedTeam],
    {
      onError: () => {
        /* Display errors in the list. */
      },
    },
  );
  const projects = data?.teamId === selectedTeam ? data?.projects : undefined;
  return (
    <List
      navigationTitle={`Choose Project · ${FEATURES[feature].title}`}
      selectedItemId={savedSelection?.projectId}
      isLoading={isLoading}
      searchBarPlaceholder="Search Projects…"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Switch Team"
          value={selectedTeam ?? "personal"}
          onChange={(value) => updateSelectedTeam(value)}
        >
          <List.Dropdown.Item title={user?.username ?? "Personal Account"} value="personal" icon={Icon.Person} />
          {selectedTeam && (
            <List.Dropdown.Item
              title={teams?.find((team: Team) => team.id === selectedTeam)?.name ?? selectedTeam}
              value={selectedTeam}
              icon={Icon.TwoPeople}
            />
          )}
          {teams
            ?.filter((team: Team) => team.id !== selectedTeam)
            .map((team: Team) => (
              <List.Dropdown.Item key={team.id} title={team.name} value={team.id} icon={Icon.TwoPeople} />
            ))}
        </List.Dropdown>
      }
      actions={
        <ActionPanel>
          <Action title="Refresh Projects" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <List.EmptyView
        title={error ? "Couldn't load projects" : "No projects in this scope"}
        description={error?.message ?? "Choose another team or check your access token"}
      />
      {!error &&
        projects?.map((project) => (
          <List.Item
            key={project.id}
            id={project.id}
            title={project.name}
            subtitle={project.framework ?? undefined}
            keywords={[project.id, project.framework ?? ""]}
            accessories={
              savedSelection?.projectId === project.id
                ? [{ icon: Icon.CheckCircle, text: "Widget", tooltip: "Project used by this widget" }]
                : []
            }
            icon={Icon.Box}
            actions={
              <ActionPanel>
                <Action
                  title={`View ${FEATURES[feature].title}`}
                  icon={Icon.CheckCircle}
                  onAction={() => {
                    if (!project.accountId) throw new Error("Project response is missing its owner ID");
                    const teamId = project.accountId.startsWith("team_") ? project.accountId : undefined;
                    return onSelect({
                      projectId: project.id,
                      projectName: project.name,
                      ownerId: project.accountId,
                      teamId,
                      ownerSlug:
                        teams?.find((team: Team) => team.id === project.accountId)?.slug ??
                        (!teamId ? user?.username : undefined),
                      period: savedSelection?.period ?? "7d",
                    });
                  }}
                />
                <Action
                  title="Use for Widget"
                  icon={Icon.AppWindowGrid3x3}
                  onAction={async () => {
                    if (!project.accountId) throw new Error("Project response is missing its owner ID");
                    const teamId = project.accountId.startsWith("team_") ? project.accountId : undefined;
                    const selection = {
                      projectId: project.id,
                      projectName: project.name,
                      ownerId: project.accountId,
                      teamId,
                      ownerSlug:
                        teams?.find((team: Team) => team.id === project.accountId)?.slug ??
                        (!teamId ? user?.username : undefined),
                      period: savedSelection?.period ?? "7d",
                    };
                    await saveWidgetSelection(feature, selection);
                    await onWidgetSaved();
                  }}
                />
                <Action.CopyToClipboard title="Copy Project ID" content={project.id} />
                <Action title="Refresh Projects" icon={Icon.ArrowClockwise} onAction={revalidate} />
              </ActionPanel>
            }
          />
        ))}
    </List>
  );
}
export function PeriodSelector({ selection, changePeriod }: Pick<FeatureViewProps, "selection" | "changePeriod">) {
  return (
    <List.Dropdown tooltip="Time Range" value={selection.period} onChange={(value) => changePeriod(value as Period)}>
      {PERIODS.map((period) => (
        <List.Dropdown.Item key={period.value} title={period.title} value={period.value} />
      ))}
    </List.Dropdown>
  );
}
export function FeatureActions({
  feature,
  selection,
  changeProject,
  refresh,
}: {
  feature: Feature;
  selection: ProjectSelection;
  changeProject: () => void;
  refresh: () => Promise<unknown>;
}) {
  return (
    <>
      <Action.OpenInBrowser title="Open in Vercel" url={dashboardUrl(feature, selection)} />
      <Action
        title="Use for Widget"
        icon={Icon.AppWindowGrid3x3}
        onAction={() => saveWidgetSelection(feature, selection)}
      />
      <Action title="Change Project / Team" icon={Icon.Folder} onAction={changeProject} />
      <Action
        title="Refresh Data"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={async () => {
          await refresh();
        }}
      />
    </>
  );
}

async function saveWidgetSelection(feature: Feature, selection: ProjectSelection) {
  await saveSelection(feature, selection);
  await showToast({ style: Toast.Style.Success, title: "Widget project updated", message: selection.projectName });
}
