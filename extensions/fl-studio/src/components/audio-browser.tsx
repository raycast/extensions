import {
  Action,
  ActionPanel,
  Clipboard,
  getDefaultApplication,
  getFrontmostApplication,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { AudioDetail } from "./audio-detail.js";
import { ManageLocations } from "./manage-locations.js";
import { ProjectBrowser } from "./project-browser.js";
import { ProjectContents } from "./project-contents.js";
import { SortSubmenu } from "./sort-submenu.js";
import { useLocations } from "../hooks/use-locations.js";
import { AUDIO_SCAN_CAP, scanAllLocationsAudio } from "../lib/audio-scanner.js";
import { listFlpFiles, listProjectFlpFiles, type DiscoveredProject } from "../lib/project-scanner.js";
import { DEFAULT_PROJECT_SORT, filterAndSortProjects, type ProjectSort } from "../lib/project-search.js";
import type { Location } from "../models/location.js";
import {
  getProjectLocations,
  locationIcon,
  openProject,
  PRIMARY_LOCATION_ID,
  resolvePrimaryLocation,
  shouldScanRenders,
} from "../utils.js";

const ALL_LOCATIONS = "all";
const IS_WINDOWS = process.platform === "win32";

type AudioBrowserProps = {
  scopeProject?: Pick<DiscoveredProject, "id" | "name" | "path" | "kind">;
};

async function runFileAction(action: () => Promise<void>, failure: string, success?: string) {
  try {
    await action();
    if (success) await showToast({ style: Toast.Style.Success, title: success });
  } catch (error) {
    await showFailureToast(error, { title: failure });
  }
}

async function safeGetFrontmostApplication() {
  return getFrontmostApplication().catch(() => undefined);
}

async function safeGetDefaultApplication(path: string) {
  return getDefaultApplication(path).catch(() => undefined);
}

// Look up versions at action time so the newest saved FLP can open after a rescan or a new save.
// Root-level loose FLPs stay scoped to that root directory so sibling project folders are not opened instead.
async function openNewestProject(directory: string, includeNested: boolean) {
  const versions = includeNested
    ? await listProjectFlpFiles(directory)
    : (await listFlpFiles(directory)).sort((a, b) => b.modifiedAt - a.modifiedAt || a.name.localeCompare(b.name, "en"));
  const [latest] = versions;
  if (!latest) throw new Error("There are no FLP files in this folder.");
  await openProject(latest.path);
}

function scanAudioWithPreferences(locations: Location[], primaryLocationId: string, isProjectScope: boolean) {
  return scanAllLocationsAudio(locations, primaryLocationId, {
    scanRenders: shouldScanRenders(),
    isProjectScope,
  });
}

export function AudioBrowser({ scopeProject }: AudioBrowserProps = {}) {
  const isScoped = scopeProject !== undefined;
  const { pop } = useNavigation();
  const { locations, isReady, loadError, isLoading: isLoadingLocations, reload } = useLocations();
  const {
    data: primaryResolution,
    isLoading: isResolvingPrimary,
    revalidate: revalidatePrimary,
  } = usePromise(resolvePrimaryLocation, [], { execute: !isScoped });
  const { data: frontmostApp } = usePromise(safeGetFrontmostApplication);
  const [searchText, setSearchText] = useState("");
  const [filter, setFilter] = useState(ALL_LOCATIONS);
  const [sort, setSort] = useState<ProjectSort>(DEFAULT_PROJECT_SORT);
  const [isShowingDetail, setIsShowingDetail] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  const primaryLocation = primaryResolution?.location;
  const audioLocations = useMemo<Location[]>(() => {
    if (scopeProject) {
      return [{ id: scopeProject.id, name: scopeProject.name, path: scopeProject.path }];
    }
    return getProjectLocations(primaryLocation, locations);
  }, [scopeProject, primaryLocation, locations]);

  const canScan = isScoped ? true : isReady && !isResolvingPrimary && audioLocations.length > 0;
  const {
    data,
    isLoading: isScanning,
    error,
    revalidate,
  } = usePromise(scanAudioWithPreferences, [audioLocations, PRIMARY_LOCATION_ID, isScoped], { execute: canScan });
  const scanData = useMemo(() => (canScan ? (data ?? []) : []), [canScan, data]);

  const formats = useMemo(
    () => [...new Set(scanData.flatMap(({ files }) => files.map(({ extension }) => extension)))].sort(),
    [scanData],
  );
  const activeFilter =
    (!isScoped && audioLocations.some(({ id }) => filter === `location:${id}`)) ||
    formats.some((format) => filter === `format:${format}`)
      ? filter
      : ALL_LOCATIONS;

  const sections = useMemo(
    () =>
      scanData
        .filter(({ location }) => !activeFilter.startsWith("location:") || activeFilter === `location:${location.id}`)
        .map((scan) => {
          const files = scan.files
            .filter(({ extension }) => !activeFilter.startsWith("format:") || activeFilter === `format:${extension}`)
            .map((file) => ({
              ...file,
              files: [],
              extraTerms: file.projectName ? [file.projectName, file.extension.slice(1)] : [file.extension.slice(1)],
            }));
          return { ...scan, visibleFiles: filterAndSortProjects(files, searchText, sort) };
        }),
    [scanData, activeFilter, searchText, sort],
  );
  const visibleFiles = sections.flatMap((section) => section.visibleFiles);
  const unavailable = sections.flatMap(({ location, health }) =>
    health.status === "available"
      ? []
      : [{ id: `unavailable:${location.id}`, name: location.name, reason: health.message }],
  );
  const selectedWarning = unavailable.find(({ id }) => id === selectedItemId);
  const selectedFile = selectedWarning
    ? undefined
    : (visibleFiles.find(({ id }) => id === selectedItemId) ?? visibleFiles[0]);

  const { data: defaultApp } = usePromise(safeGetDefaultApplication, [selectedFile?.path ?? ""], {
    execute: Boolean(selectedFile?.path),
  });

  const isLoading = (!isScoped && (isLoadingLocations || isResolvingPrimary)) || isScanning;
  const scanError = (!isScoped ? loadError : undefined) ?? error;
  const unavailableDescription = unavailable.map(({ name, reason }) => `${name}: ${reason}`).join("\n");
  const truncatedDescription = sections
    .filter(({ truncated }) => truncated)
    .map(({ location }) => `${location.name}: ${AUDIO_SCAN_CAP}+ files. The scan reached its limit.`)
    .join("\n");

  let emptyTitle = "No audio files found";
  let emptyDescription = isScoped
    ? "No audio renders were found in this project folder."
    : "No supported audio files were found in the available folders.";
  if (scanError) {
    emptyTitle = loadError && !isScoped ? "Could not load locations" : "Could not scan audio files";
    emptyDescription = scanError.message;
  } else if (!isScoped && audioLocations.length === 0) {
    emptyTitle = "FL Studio Projects folder not found";
    emptyDescription =
      primaryResolution?.missingMessage ??
      "Set your FL Studio Projects folder in Extension Preferences or add a location.";
  } else if (sections.length > 0 && sections.length === unavailable.length) {
    emptyTitle = "No locations available";
    emptyDescription = unavailableDescription;
  } else {
    if (scanData.some(({ files }) => files.length > 0)) {
      emptyTitle = "No matching audio files";
      emptyDescription = "Try a different search or filter.";
    }
    emptyDescription = [emptyDescription, unavailableDescription, truncatedDescription].filter(Boolean).join("\n");
  }

  const handleRefreshAll = async () => {
    if (isScoped) {
      await revalidate();
      return;
    }
    await Promise.all([reload(), revalidatePrimary(), canScan ? revalidate() : undefined]);
  };

  const refresh = (
    <Action
      title="Refresh Audio"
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

  const showDropdown = !isScoped || formats.length > 0;
  const pasteTitle = frontmostApp ? `Paste to ${frontmostApp.name}` : "Paste in Active App";
  const pasteIcon = frontmostApp ? { fileIcon: frontmostApp.path } : Icon.Clipboard;

  return (
    <List
      isLoading={isLoading}
      navigationTitle={scopeProject ? `${scopeProject.name} Audio` : undefined}
      searchBarPlaceholder={scopeProject ? `Search audio in ${scopeProject.name}` : "Search audio files"}
      searchText={searchText}
      filtering={false}
      onSearchTextChange={setSearchText}
      isShowingDetail={isShowingDetail}
      selectedItemId={selectedWarning?.id ?? selectedFile?.id}
      onSelectionChange={setSelectedItemId}
      searchBarAccessory={
        showDropdown ? (
          <List.Dropdown tooltip="Filter Audio Files" value={activeFilter} onChange={setFilter}>
            <List.Dropdown.Item
              title={isScoped ? "All Formats" : "All Locations"}
              icon={Icon.AppWindowGrid2x2}
              value={ALL_LOCATIONS}
            />
            {!isScoped && audioLocations.length > 0 && (
              <List.Dropdown.Section title="Locations">
                {audioLocations.map((location) => (
                  <List.Dropdown.Item
                    key={location.id}
                    title={location.name}
                    icon={locationIcon(location.id)}
                    value={`location:${location.id}`}
                  />
                ))}
              </List.Dropdown.Section>
            )}
            {formats.length > 0 && (
              <List.Dropdown.Section title="Formats">
                {formats.map((extension) => (
                  <List.Dropdown.Item
                    key={extension}
                    title={extension.slice(1).toUpperCase()}
                    value={`format:${extension}`}
                  />
                ))}
              </List.Dropdown.Section>
            )}
          </List.Dropdown>
        ) : undefined
      }
    >
      {!isLoading && (scanError || visibleFiles.length === 0) && (
        <List.EmptyView
          icon={scanError || unavailable.length > 0 || audioLocations.length === 0 ? Icon.Warning : Icon.Music}
          title={emptyTitle}
          description={emptyDescription}
          actions={
            <ActionPanel>
              {isScoped && (
                <Action
                  title="Go to Project"
                  icon="fl-studio.png"
                  shortcut={{
                    macOS: { modifiers: ["cmd"], key: "g" },
                    Windows: { modifiers: ["ctrl"], key: "g" },
                  }}
                  onAction={pop}
                />
              )}
              {scopeProject?.kind === "folder" && (
                <Action.Push
                  title="Open Directory"
                  icon={Icon.Folder}
                  target={<ProjectContents directory={scopeProject.path} title={scopeProject.name} />}
                />
              )}
              {!isScoped && audioLocations.length === 0 ? preferences : refresh}
              {!isScoped && manageLocations}
              {!isScoped && (audioLocations.length === 0 ? refresh : preferences)}
            </ActionPanel>
          }
        />
      )}
      {!scanError &&
        visibleFiles.length > 0 &&
        sections.map(({ location, health, visibleFiles: files, truncated }) => {
          const visibleCount = `${files.length} ${files.length === 1 ? "file" : "files"}`;
          const capLabel = `${AUDIO_SCAN_CAP}+ files`;
          const subtitle = truncated
            ? files.length === AUDIO_SCAN_CAP
              ? capLabel
              : `${visibleCount} shown · ${capLabel}`
            : visibleCount;
          return (
            <List.Section key={location.id} title={location.name} subtitle={subtitle}>
              {health.status !== "available" && (
                <List.Item
                  id={`unavailable:${location.id}`}
                  title="Location unavailable"
                  subtitle={health.message}
                  icon={Icon.Warning}
                  actions={
                    <ActionPanel>
                      {refresh}
                      {!isScoped && manageLocations}
                      {!isScoped && preferences}
                    </ActionPanel>
                  }
                />
              )}
              {files.map((file) => {
                const { projectFolder } = file;
                const resolvedDefaultApp = file.id === selectedFile?.id ? defaultApp : undefined;
                const openDefaultTitle = resolvedDefaultApp
                  ? `Open in ${resolvedDefaultApp.name}`
                  : "Open in Default App";
                const openDefaultIcon = resolvedDefaultApp ? { fileIcon: resolvedDefaultApp.path } : Icon.AppWindow;

                return (
                  <List.Item
                    key={file.id}
                    id={file.id}
                    title={file.name}
                    subtitle={isScoped ? undefined : file.projectName}
                    icon={{ fileIcon: file.path }}
                    quickLook={{ path: file.path, name: file.name }}
                    accessories={isShowingDetail ? [] : [{ date: new Date(file.modifiedAt) }]}
                    detail={
                      isShowingDetail && file.id === selectedFile?.id ? (
                        <AudioDetail key={JSON.stringify([file.path, file.modifiedAt, file.size])} file={file} />
                      ) : undefined
                    }
                    actions={
                      <ActionPanel>
                        <ActionPanel.Section>
                          <Action.Paste title={pasteTitle} icon={pasteIcon} content={{ file: file.path }} />
                          <Action.CopyToClipboard title="Copy to Clipboard" content={{ file: file.path }} />
                          <Action
                            title="Paste and Keep Window Open"
                            icon={pasteIcon}
                            shortcut={{
                              macOS: { modifiers: ["opt"], key: "return" },
                              Windows: { modifiers: ["alt"], key: "return" },
                            }}
                            onAction={() =>
                              runFileAction(
                                () => Clipboard.paste({ file: file.path }, { closeMainWindow: false }),
                                "Could not paste file",
                                frontmostApp ? `Pasted to ${frontmostApp.name}` : "Pasted file",
                              )
                            }
                          />
                        </ActionPanel.Section>
                        <ActionPanel.Section title="Preview & Project">
                          <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />
                          {isScoped ? (
                            <Action
                              title="Go to Project"
                              icon="fl-studio.png"
                              shortcut={{
                                macOS: { modifiers: ["cmd"], key: "g" },
                                Windows: { modifiers: ["ctrl"], key: "g" },
                              }}
                              onAction={pop}
                            />
                          ) : (
                            projectFolder && (
                              <Action.Push
                                title="Go to Project"
                                icon="fl-studio.png"
                                shortcut={{
                                  macOS: { modifiers: ["cmd"], key: "g" },
                                  Windows: { modifiers: ["ctrl"], key: "g" },
                                }}
                                target={
                                  <ProjectBrowser initialSelectedProjectPath={projectFolder} initialShowingDetail />
                                }
                              />
                            )
                          )}
                          {projectFolder && (
                            <Action
                              title="Open Project"
                              icon="fl-studio.png"
                              shortcut={{
                                macOS: { modifiers: ["cmd", "shift"], key: "g" },
                                Windows: { modifiers: ["ctrl", "shift"], key: "g" },
                              }}
                              onAction={() =>
                                runFileAction(
                                  () => openNewestProject(projectFolder, !file.projectIsRoot),
                                  "Could not open project",
                                )
                              }
                            />
                          )}
                        </ActionPanel.Section>
                        <ActionPanel.Section title="File">
                          <Action.Open
                            title={openDefaultTitle}
                            icon={openDefaultIcon}
                            target={file.path}
                            shortcut={Keyboard.Shortcut.Common.Open}
                          />
                          <Action.OpenWith path={file.path} shortcut={Keyboard.Shortcut.Common.OpenWith} />
                          <Action.ShowInFinder
                            path={file.path}
                            title={IS_WINDOWS ? "Show in Explorer" : "Show in Finder"}
                            shortcut={{
                              macOS: { modifiers: ["cmd", "shift"], key: "f" },
                              Windows: { modifiers: ["ctrl", "shift"], key: "f" },
                            }}
                          />
                          <Action.CopyToClipboard
                            title="Copy Path"
                            content={file.path}
                            shortcut={Keyboard.Shortcut.Common.CopyPath}
                          />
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
                          {!isScoped && manageLocations}
                          {refresh}
                          {!isScoped && preferences}
                        </ActionPanel.Section>
                      </ActionPanel>
                    }
                  />
                );
              })}
            </List.Section>
          );
        })}
    </List>
  );
}
