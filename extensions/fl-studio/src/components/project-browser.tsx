import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
  trash,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { dirname } from "node:path";
import { useEffect, useMemo, useRef, useState } from "react";
import { AudioBrowser } from "./audio-browser.js";
import { ManageLocations } from "./manage-locations.js";
import { ProjectContents } from "./project-contents.js";
import { OpenProjectAction, ProjectVersionsSubmenu } from "./project-versions.js";
import { SortSubmenu } from "./sort-submenu.js";
import { useLocations } from "../hooks/use-locations.js";
import { useProjectRecords } from "../hooks/use-project-records.js";
import { readFlpMetadata } from "../lib/flp-parser.js";
import { isSubpath, pathsEqual } from "../lib/paths.js";
import { moveProject } from "../lib/project-mover.js";
import {
  matchProjectRecords,
  moveProjectRecords,
  removeTagFromRecords,
  upsertProjectRecord,
} from "../lib/project-records.js";
import { scanAllLocationsProjects, type DiscoveredProject, type LocationProjectScan } from "../lib/project-scanner.js";
import { DEFAULT_PROJECT_SORT, filterAndSortProjects, type ProjectSort } from "../lib/project-search.js";
import type { Location } from "../models/location.js";
import { normalizeTags, type ProjectRecord, type ProjectRecordValues } from "../models/project-record.js";
import {
  displayPath,
  getProjectLocations,
  locationIcon,
  PRIMARY_LOCATION_ID,
  resolvePrimaryLocation,
} from "../utils.js";

const ALL_LOCATIONS = "all";
const FAVORITES = "favorites";
const EMPTY_VALUES: ProjectRecordValues = { tags: [], pinned: false, favorite: false };
const IS_WINDOWS = process.platform === "win32";

type ProjectBrowserProps = {
  initialSelectedProjectPath?: string;
  initialShowingDetail?: boolean;
};

type ProjectView = DiscoveredProject & {
  locationPath: string;
  record?: ProjectRecord;
  tags: string[];
  pinned: boolean;
  favorite: boolean;
  extraTerms: string[];
};

async function showRecordError(title: string, error: unknown) {
  await showFailureToast(error, { title });
}

function ProjectDetail({ project }: { project: ProjectView }) {
  const { data, isLoading } = usePromise(readFlpMetadata, [project.latestFile.path]);
  const metadata = data?.status === "ok" ? data.metadata : undefined;
  const Label = List.Item.Detail.Metadata.Label;
  const TagList = List.Item.Detail.Metadata.TagList;
  const fields = [
    ["BPM", metadata?.bpm ? String(metadata.bpm) : undefined],
    ["FL Studio Version", metadata?.flVersion],
    ["Title", metadata?.title],
    ["Artist", metadata?.artist],
    ["Genre", metadata?.genre],
    ["Comments", metadata?.comment],
  ] as const;

  return (
    <List.Item.Detail
      isLoading={isLoading}
      metadata={
        <List.Item.Detail.Metadata>
          {fields.map(([title, text]) => text && <Label key={title} title={title} text={text} />)}
          {data?.status === "dataless" && <Label title="FL Studio Metadata" text="Not downloaded" />}
          {data?.status === "unavailable" && <Label title="FL Studio Metadata" text="Unavailable" />}
          <Label title="Latest File" text={project.latestFile.name} />
          <Label title="Version Count" text={String(project.files.length)} />
          <Label title="Audio Renders" text={String(project.audioFiles.length)} />
          <Label title="Last Modified" text={new Date(project.modifiedAt).toLocaleString()} />
          <Label title="Full Path" text={displayPath(project.path)} />
          {project.tags.length > 0 && (
            <TagList title="Tags">
              {project.tags.map((tag) => (
                <TagList.Item key={tag} text={tag} />
              ))}
            </TagList>
          )}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

function projectAccessories(project: ProjectView) {
  return [
    ...(project.favorite ? [{ icon: { source: Icon.Star, tintColor: Color.Yellow }, tooltip: "Favorite" }] : []),
    ...project.tags.slice(0, 2).map((tag) => ({ tag })),
    ...(project.tags.length > 2 ? [{ text: `+${project.tags.length - 2}` }] : []),
    { date: new Date(project.modifiedAt), tooltip: project.latestFile.name },
  ];
}

type UpdateValues = (current: ProjectRecordValues) => ProjectRecordValues;

function ProjectTagsSubmenu({
  project,
  knownTags,
  onUpdate,
}: {
  project: ProjectView;
  knownTags: string[];
  onUpdate: (update: UpdateValues) => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const allTags = useMemo(() => normalizeTags([...knownTags, ...project.tags]), [knownTags, project.tags]);
  const [normalizedQuery] = useMemo(() => normalizeTags([query]), [query]);
  const filteredTags = useMemo(() => {
    if (!normalizedQuery) return allTags;
    return allTags.filter((tag) => tag.includes(normalizedQuery));
  }, [allTags, normalizedQuery]);
  const canCreate = Boolean(normalizedQuery) && !allTags.includes(normalizedQuery);

  const quickUpdate = async (update: UpdateValues, toastTitle: string) => {
    try {
      await onUpdate(update);
      await showToast({ style: Toast.Style.Success, title: toastTitle });
    } catch (error) {
      await showRecordError("Could not update tags", error);
    }
  };

  return (
    <ActionPanel.Submenu
      title="Edit Tags"
      icon={Icon.Tag}
      shortcut={Keyboard.Shortcut.Common.Edit}
      filtering={false}
      onSearchTextChange={setQuery}
      onOpen={() => setQuery("")}
    >
      {filteredTags.map((tag) => {
        const assigned = project.tags.includes(tag);
        return (
          <Action
            key={tag}
            title={tag}
            icon={assigned ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Circle}
            onAction={() =>
              quickUpdate(
                (current) => ({
                  ...current,
                  tags: assigned ? current.tags.filter((item) => item !== tag) : [...current.tags, tag],
                }),
                assigned ? `Removed "${tag}"` : `Assigned "${tag}"`,
              )
            }
          />
        );
      })}
      {canCreate && (
        <Action
          title={`Add "${normalizedQuery}"`}
          icon={Icon.Plus}
          onAction={() =>
            quickUpdate(
              (current) => ({ ...current, tags: [...current.tags, normalizedQuery] }),
              `Added "${normalizedQuery}"`,
            )
          }
        />
      )}
    </ActionPanel.Submenu>
  );
}

function ProjectOrganizationActions({
  project,
  knownTags,
  selectedTag,
  onUpdate,
  onDeleteTag,
}: {
  project: ProjectView;
  knownTags: string[];
  selectedTag?: string;
  onUpdate: (update: UpdateValues) => Promise<void>;
  onDeleteTag: (tag: string) => Promise<void>;
}) {
  const quickUpdate = async (update: UpdateValues) => {
    try {
      await onUpdate(update);
    } catch (error) {
      await showRecordError("Could not update project", error);
    }
  };

  return (
    <>
      <Action
        title={project.pinned ? "Unpin Project" : "Pin Project"}
        icon={project.pinned ? Icon.PinDisabled : Icon.Pin}
        shortcut={Keyboard.Shortcut.Common.Pin}
        onAction={() => quickUpdate((current) => ({ ...current, pinned: !current.pinned }))}
      />
      <Action
        title={project.favorite ? "Remove from Favorites" : "Favorite Project"}
        icon={project.favorite ? Icon.StarDisabled : Icon.Star}
        shortcut={{
          macOS: { modifiers: ["cmd", "shift"], key: "b" },
          Windows: { modifiers: ["ctrl", "shift"], key: "b" },
        }}
        onAction={() => quickUpdate((current) => ({ ...current, favorite: !current.favorite }))}
      />
      <ProjectTagsSubmenu project={project} knownTags={knownTags} onUpdate={onUpdate} />
      {selectedTag && (
        <Action
          title="Delete Tag"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          onAction={() => onDeleteTag(selectedTag)}
        />
      )}
    </>
  );
}

export function ProjectBrowser({ initialSelectedProjectPath, initialShowingDetail = false }: ProjectBrowserProps = {}) {
  const { locations, isReady, loadError, isLoading: isLoadingLocations, reload } = useLocations();
  const {
    data: primaryResolution,
    isLoading: isResolvingPrimary,
    revalidate: revalidatePrimary,
  } = usePromise(resolvePrimaryLocation);
  const {
    records,
    isReady: recordsReady,
    isLoading: isLoadingRecords,
    loadError: recordsError,
    reload: reloadRecords,
    saveRecords,
  } = useProjectRecords();
  const [searchText, setSearchText] = useState("");
  const [filter, setFilter] = useState(ALL_LOCATIONS);
  const [sort, setSort] = useState<ProjectSort>(DEFAULT_PROJECT_SORT);
  const [isShowingDetail, setIsShowingDetail] = useState(initialShowingDetail);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const checkedScan = useRef<LocationProjectScan[] | undefined>(undefined);
  const appliedInitialSelection = useRef(false);

  const primaryLocation = primaryResolution?.location;
  const searchLocations = useMemo(() => getProjectLocations(primaryLocation, locations), [primaryLocation, locations]);
  const canScan = isReady && !isResolvingPrimary && searchLocations.length > 0;
  const {
    data,
    isLoading: isScanning,
    error,
    revalidate,
  } = usePromise(scanAllLocationsProjects, [searchLocations, PRIMARY_LOCATION_ID], { execute: canScan });
  const scanData = useMemo(() => (canScan ? (data ?? []) : []), [canScan, data]);

  const recordMatch = useMemo(() => matchProjectRecords(records, scanData), [records, scanData]);
  useEffect(() => {
    if (recordsError) void showRecordError("Could not load project details", recordsError);
  }, [recordsError]);

  useEffect(() => {
    if (!canScan || !recordsReady || !data || isScanning || error || checkedScan.current === data) return;
    checkedScan.current = data;
    if (recordMatch.relinked.length === 0) return;

    void saveRecords((current) => {
      const { relinked } = current === records ? recordMatch : matchProjectRecords(current, data);
      if (relinked.length === 0) return current;
      const updates = new Map(relinked.map((record) => [record.id, record]));
      return current.map((record) => updates.get(record.id) ?? record);
    }).catch((error: unknown) => showRecordError("Could not relink project details", error));
  }, [canScan, data, error, isScanning, recordMatch, records, recordsReady, saveRecords]);

  const projectViews = useMemo(
    () =>
      scanData.map((scan) => ({
        ...scan,
        projects: scan.projects.map((project): ProjectView => {
          const record = recordMatch.byProjectId.get(project.id);
          const tags = record?.tags ?? [];
          return {
            ...project,
            locationPath: scan.location.path,
            record,
            tags,
            pinned: record?.pinned ?? false,
            favorite: record?.favorite ?? false,
            extraTerms: tags,
          };
        }),
      })),
    [scanData, recordMatch],
  );

  const savedTags = useMemo(
    () => normalizeTags(projectViews.flatMap(({ projects }) => projects.flatMap(({ tags }) => tags))),
    [projectViews],
  );
  const activeFilter =
    filter === FAVORITES ||
    searchLocations.some(({ id }) => `location:${id}` === filter) ||
    savedTags.some((tag) => `tag:${tag}` === filter)
      ? filter
      : ALL_LOCATIONS;
  const selectedTag = activeFilter.startsWith("tag:") ? activeFilter.slice("tag:".length) : undefined;
  const locationFilter = activeFilter.startsWith("location:");
  const organizationFilter = !locationFilter && activeFilter !== ALL_LOCATIONS;

  const handleDeleteTag = async (tag: string) => {
    const affectedCount = records.filter(({ tags }) => tags.includes(tag)).length;
    const confirmed = await confirmAlert({
      title: `Delete "${tag}"?`,
      message: `This removes "${tag}" from ${affectedCount === 1 ? "1 project" : `${affectedCount} projects`} and deletes it from your tags.`,
      primaryAction: {
        title: "Delete Tag",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    try {
      await saveRecords((current) => removeTagFromRecords(current, tag));
      setFilter(ALL_LOCATIONS);
      await showToast({ style: Toast.Style.Success, title: `Deleted "${tag}"` });
    } catch (error) {
      await showRecordError("Could not delete tag", error);
    }
  };

  const sections = useMemo(
    () =>
      projectViews
        .filter(({ location }) => !locationFilter || activeFilter === `location:${location.id}`)
        .map((scan) => {
          const projects = scan.projects.filter((project) => {
            if (activeFilter === FAVORITES) return project.favorite;
            if (selectedTag) return project.tags.includes(selectedTag);
            return true;
          });
          return { ...scan, visibleProjects: filterAndSortProjects(projects, searchText, sort) };
        }),
    [projectViews, locationFilter, activeFilter, selectedTag, searchText, sort],
  );

  const pinnedProjects = useMemo(
    () =>
      filterAndSortProjects(
        sections.flatMap((section) => section.visibleProjects.filter((project) => project.pinned)),
        searchText,
        sort,
      ),
    [sections, searchText, sort],
  );
  const unpinnedSections = useMemo(
    () =>
      sections.map((section) => ({
        ...section,
        visibleProjects: section.visibleProjects.filter((project) => !project.pinned),
      })),
    [sections],
  );

  const visibleProjects = useMemo(
    () => [...pinnedProjects, ...unpinnedSections.flatMap((section) => section.visibleProjects)],
    [pinnedProjects, unpinnedSections],
  );

  useEffect(() => {
    if (!initialSelectedProjectPath || appliedInitialSelection.current || visibleProjects.length === 0) return;
    const match =
      visibleProjects.find(
        (project) =>
          pathsEqual(project.path, initialSelectedProjectPath) ||
          (project.kind === "file" && pathsEqual(dirname(project.path), initialSelectedProjectPath)),
      ) ??
      visibleProjects.find(
        (project) => project.kind === "folder" && isSubpath(project.path, initialSelectedProjectPath),
      );
    if (match) {
      setSelectedItemId(match.id);
      appliedInitialSelection.current = true;
    }
  }, [initialSelectedProjectPath, visibleProjects]);

  const unavailable = sections.flatMap(({ location, health }) =>
    health.status === "available"
      ? []
      : [{ id: `unavailable:${location.id}`, name: location.name, reason: health.message }],
  );
  const selectedUnavailable = organizationFilter ? undefined : unavailable.find(({ id }) => id === selectedItemId);
  const selectedProject = selectedUnavailable
    ? undefined
    : (visibleProjects.find(({ id }) => id === selectedItemId) ?? visibleProjects[0]);

  const isLoading = isLoadingLocations || isResolvingPrimary || isScanning || isLoadingRecords;
  const scanError = loadError ?? error;
  const unavailableDescription = unavailable.map(({ name, reason }) => `${name}: ${reason}`).join("\n");
  let emptyTitle = "No projects found";
  let emptyDescription = "No .flp files were found in the available folders.";
  if (scanError) {
    emptyTitle = loadError ? "Could not load locations" : "Could not scan projects";
    emptyDescription = scanError.message;
  } else if (searchLocations.length === 0) {
    emptyTitle = "FL Studio Projects folder not found";
    emptyDescription =
      primaryResolution?.missingMessage ??
      "Set your FL Studio Projects folder in Extension Preferences or add a location.";
  } else if (sections.length > 0 && sections.length === unavailable.length) {
    emptyTitle = "No locations available";
    emptyDescription = unavailableDescription;
  } else if (organizationFilter) {
    emptyTitle = "No matching projects";
    emptyDescription = "Try a different search or filter.";
  } else if (sections.some(({ projects }) => projects.length > 0)) {
    emptyTitle = "No matching projects";
    emptyDescription = "Try a different search.";
  } else if (locationFilter && data?.some(({ projects }) => projects.length > 0)) {
    emptyTitle = "No projects shown for this location";
    emptyDescription = "Choose All Locations to see other projects.";
  }
  if (!scanError && unavailable.length > 0 && unavailable.length < sections.length) {
    emptyDescription += `\n${unavailableDescription}`;
  }

  const handleRefreshAll = async () => {
    await Promise.all([reload(), revalidatePrimary(), canScan ? revalidate() : undefined, reloadRecords()]);
  };

  async function handleMoveProject(project: ProjectView, destination: Location) {
    const sourceLocation = searchLocations.find((location) => location.id === project.locationId);
    if (!sourceLocation) return;

    const confirmed = await confirmAlert({
      title: `Move "${project.name}"?`,
      message: `Move this project from ${sourceLocation.name} to ${destination.name}? Its files will move on disk, and saved pins, favorites, and tags will move with it.`,
      primaryAction: { title: "Move Project" },
    });
    if (!confirmed) return;

    const toast = await showToast({ style: Toast.Style.Animated, title: `Moving ${project.name}...` });
    let moved;
    try {
      moved = await moveProject(project, sourceLocation, destination, { trash });
    } catch (error) {
      await showFailureToast(error, { title: "Could not move project" });
      return;
    }

    let recordUpdateFailed = false;
    if (recordsReady) {
      try {
        await saveRecords((current) => moveProjectRecords(current, [moved.recordMove]));
      } catch (error) {
        recordUpdateFailed = true;
        await showFailureToast(error, { title: "Moved project, but could not update saved details" });
      }
    }
    await revalidate();
    if (!recordUpdateFailed) {
      toast.style = Toast.Style.Success;
      toast.title = `Moved to ${destination.name}`;
    }
  }

  const refresh = (
    <Action
      title="Refresh Projects"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={handleRefreshAll}
    />
  );
  const manageLocations = (
    <Action.Push
      title="Manage Locations"
      icon={Icon.Folder}
      shortcut={{
        macOS: { modifiers: ["cmd", "shift"], key: "l" },
        Windows: { modifiers: ["ctrl", "shift"], key: "l" },
      }}
      target={<ManageLocations onLocationsChanged={handleRefreshAll} />}
    />
  );
  const preferences = (
    <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
  );

  const renderProjectItem = (project: ProjectView, showLocationSubtitle = false) => (
    <List.Item
      key={project.id}
      id={project.id}
      title={project.name}
      subtitle={showLocationSubtitle ? project.locationName : undefined}
      icon={{ fileIcon: project.path }}
      accessories={isShowingDetail ? [] : projectAccessories(project)}
      detail={
        isShowingDetail && project.id === selectedProject?.id ? (
          <ProjectDetail key={JSON.stringify([project.latestFile.path, project.modifiedAt])} project={project} />
        ) : undefined
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <OpenProjectAction title="Open Project" path={project.latestFile.path} />
            {project.kind === "folder" && (
              <Action.Push
                title="Open Directory"
                icon={Icon.Folder}
                target={<ProjectContents directory={project.path} title={project.name} />}
              />
            )}
            {project.kind === "folder" && (
              <Action.Push
                title="Browse Audio"
                icon={Icon.ArrowRightCircle}
                shortcut={{
                  macOS: { modifiers: ["cmd"], key: "g" },
                  Windows: { modifiers: ["ctrl"], key: "g" },
                }}
                target={<AudioBrowser scopeProject={project} />}
              />
            )}
            {project.files.length > 1 && <ProjectVersionsSubmenu project={project} />}
          </ActionPanel.Section>
          <ActionPanel.Section title="File">
            {project.kind === "folder" && (
              <Action.Open
                title={IS_WINDOWS ? "Open in Explorer" : "Open in Finder"}
                target={project.path}
                shortcut={Keyboard.Shortcut.Common.Open}
              />
            )}
            <Action.ShowInFinder
              path={project.path}
              title={IS_WINDOWS ? "Show in Explorer" : "Show in Finder"}
              shortcut={{
                macOS: { modifiers: ["cmd", "shift"], key: "f" },
                Windows: { modifiers: ["ctrl", "shift"], key: "f" },
              }}
            />
            <Action.CopyToClipboard
              title="Copy Path"
              content={project.path}
              shortcut={Keyboard.Shortcut.Common.CopyPath}
            />
            {searchLocations.length > 1 && (
              <ActionPanel.Submenu title="Move Project to Location" icon={Icon.ArrowRight}>
                {searchLocations
                  .filter((location) => location.id !== project.locationId)
                  .map((location) => (
                    <Action
                      key={location.id}
                      title={location.name}
                      icon={locationIcon(location.id) ?? Icon.Folder}
                      onAction={() => handleMoveProject(project, location)}
                    />
                  ))}
              </ActionPanel.Submenu>
            )}
          </ActionPanel.Section>
          <ActionPanel.Section title="Organize">
            {recordsReady && (
              <ProjectOrganizationActions
                project={project}
                knownTags={savedTags}
                selectedTag={selectedTag}
                onDeleteTag={handleDeleteTag}
                onUpdate={(update) =>
                  saveRecords((current) => {
                    const match = current === records ? recordMatch : matchProjectRecords(current, scanData);
                    const existing = match.byProjectId.get(project.id);
                    return upsertProjectRecord(
                      current,
                      project,
                      project.locationPath,
                      update(existing ?? EMPTY_VALUES),
                      existing,
                    );
                  })
                }
              />
            )}
            {recordsError && (
              <Action
                title="Project Details Unavailable"
                icon={Icon.Warning}
                onAction={() => showRecordError("Project details are unavailable for editing", recordsError)}
              />
            )}
          </ActionPanel.Section>
          <ActionPanel.Section title="View">
            <Action
              title={isShowingDetail ? "Hide Details" : "Show Details"}
              icon={Icon.Sidebar}
              shortcut={{
                macOS: { modifiers: ["cmd"], key: "d" },
                Windows: { modifiers: ["ctrl"], key: "d" },
              }}
              onAction={() => setIsShowingDetail((showing) => !showing)}
            />
            <SortSubmenu sort={sort} onChange={setSort} />
          </ActionPanel.Section>
          <ActionPanel.Section>
            {manageLocations}
            {refresh}
            {preferences}
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search projects"
      searchText={searchText}
      filtering={false}
      onSearchTextChange={setSearchText}
      isShowingDetail={isShowingDetail}
      selectedItemId={selectedUnavailable?.id ?? selectedProject?.id}
      onSelectionChange={setSelectedItemId}
      searchBarAccessory={
        <List.Dropdown tooltip="Filter Projects" value={activeFilter} onChange={setFilter}>
          <List.Dropdown.Item title="All Locations" icon={Icon.AppWindowGrid2x2} value={ALL_LOCATIONS} />
          <List.Dropdown.Item title="Favorites" icon={Icon.Star} value={FAVORITES} />
          <List.Dropdown.Section title="Locations">
            {searchLocations.map((location) => (
              <List.Dropdown.Item
                key={location.id}
                title={location.name}
                icon={locationIcon(location.id)}
                value={`location:${location.id}`}
              />
            ))}
          </List.Dropdown.Section>
          {savedTags.length > 0 && (
            <List.Dropdown.Section title="Tags">
              {savedTags.map((tag) => (
                <List.Dropdown.Item key={tag} title={tag} icon={Icon.Tag} value={`tag:${tag}`} />
              ))}
            </List.Dropdown.Section>
          )}
        </List.Dropdown>
      }
    >
      {!isLoading && (scanError || visibleProjects.length === 0) && (
        <List.EmptyView
          icon={scanError || unavailable.length > 0 || searchLocations.length === 0 ? Icon.Warning : Icon.NewDocument}
          title={emptyTitle}
          description={emptyDescription}
          actions={
            <ActionPanel>
              {selectedTag && (
                <Action
                  title="Delete Tag"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  onAction={() => handleDeleteTag(selectedTag)}
                />
              )}
              {searchLocations.length === 0 ? preferences : refresh}
              {manageLocations}
              {searchLocations.length === 0 ? refresh : preferences}
            </ActionPanel>
          }
        />
      )}
      {!scanError && pinnedProjects.length > 0 && (
        <List.Section
          title="Pinned"
          subtitle={`${pinnedProjects.length} ${pinnedProjects.length === 1 ? "project" : "projects"}`}
        >
          {pinnedProjects.map((project) => renderProjectItem(project, true))}
        </List.Section>
      )}
      {!scanError &&
        visibleProjects.length > 0 &&
        unpinnedSections
          .filter(
            (section) =>
              section.visibleProjects.length > 0 || (!organizationFilter && section.health.status !== "available"),
          )
          .map(({ location, health, visibleProjects: projects }) => (
            <List.Section
              key={location.id}
              title={location.name}
              subtitle={`${projects.length} ${projects.length === 1 ? "project" : "projects"}`}
            >
              {health.status !== "available" && (
                <List.Item
                  id={`unavailable:${location.id}`}
                  title="Location unavailable"
                  subtitle={health.message}
                  icon={Icon.Warning}
                  actions={
                    <ActionPanel>
                      {refresh}
                      {manageLocations}
                      {preferences}
                    </ActionPanel>
                  }
                />
              )}
              {projects.map((project) => renderProjectItem(project))}
            </List.Section>
          ))}
    </List>
  );
}
