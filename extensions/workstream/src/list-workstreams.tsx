import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Color,
  confirmAlert,
  getApplications,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  open,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import type { Application } from "@raycast/api";
import { createDeeplink, showFailureToast, usePromise } from "@raycast/utils";
import { basename } from "node:path";
import { agentCliCommand, agentHarnesses, workInAgent } from "./agents.ts";
import { editorNames, editorTitles, jetBrainsApps } from "./editors.ts";
import {
  AddRepositoryForm,
  changeStream,
  NewStreamForm,
  SaveTemplateForm,
} from "./forms.tsx";
import { Fragment, useState } from "react";
import { openEditor, recordVisit, useRankedStreams } from "./launch.ts";
import type { Launcher } from "./launch.ts";
import { MissingCliEmptyView } from "./missing-cli.tsx";
import { fetchStreamPRs } from "./prs.ts";
import { useStreamSnapshot } from "./stream-cache.ts";
import {
  activityLabel,
  filterStreams,
  isRepoActive,
  listStreamMetadata,
  mergeStreamStatus,
  MissingCliError,
  ownerArgs,
  readPaths,
  readStatus,
  relativeTime,
  summarizeActivity,
} from "./workstream.ts";
import type {
  Editor,
  Repository,
  Settings,
  StreamFilter,
  StreamListItem,
} from "./workstream.ts";

type Refresh = () => void;

interface OpenTarget {
  path: string;
  repos?: () => Promise<string[]>;
  applications: Application[];
  defaultEditor: Editor;
  onOpened?: (launcher: Launcher) => void;
}

async function tryOpen(work: () => Promise<void>) {
  try {
    await work();
  } catch (error) {
    await showFailureToast(error, { title: "Could not open workstream" });
  }
}

function openIn(editor: Editor, target: OpenTarget) {
  return tryOpen(async () => {
    await openEditor(editor, target.path, target.applications, target.repos);
    target.onOpened?.({ editor });
  });
}

function PrimaryOpen({ target }: { target: OpenTarget }) {
  const editor = target.defaultEditor;
  return (
    <Action
      title={`Open in ${editorTitles[editor]}`}
      icon={Icon.Folder}
      onAction={() => openIn(editor, target)}
    />
  );
}

function JetBrainsRepositories({
  target,
  ide,
}: {
  target: OpenTarget;
  ide: Application;
}) {
  const { data, error, isLoading } = usePromise(async () => {
    const repos = await target.repos?.();
    return repos?.length ? repos : [target.path];
  }, []);
  return (
    <List
      navigationTitle={`Open in ${ide.name}`}
      isLoading={isLoading}
      searchBarPlaceholder="Choose a repository…"
    >
      <List.EmptyView
        title="Could Not Read Workstream"
        description={error?.message}
      />
      {data?.map((path) => (
        <List.Item
          key={path}
          title={basename(path)}
          subtitle={path}
          icon={Icon.Code}
          actions={
            <ActionPanel>
              <Action
                title={`Open in ${ide.name}`}
                icon={{ fileIcon: ide.path }}
                onAction={() => tryOpen(() => open(path, ide))}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function WorkInAgentList({ target }: { target: OpenTarget }) {
  return (
    <List navigationTitle="Work in" searchBarPlaceholder="Choose an agent…">
      {agentHarnesses.map((harness) => {
        const command = agentCliCommand(harness.id, target.path);
        return (
          <List.Item
            key={harness.id}
            title={harness.title}
            icon={command ? Icon.Terminal : Icon.AppWindow}
            subtitle={command ?? undefined}
            actions={
              <ActionPanel>
                <Action
                  title={`Work in ${harness.title}`}
                  icon={Icon.Stars}
                  onAction={() =>
                    tryOpen(async () => {
                      await workInAgent(
                        harness.id,
                        target.path,
                        target.applications,
                      );
                      target.onOpened?.({ agent: harness.id });
                    })
                  }
                />
                {command && (
                  <Action
                    title="Copy CLI Command"
                    icon={Icon.Clipboard}
                    shortcut={{ modifiers: ["opt"], key: "return" }}
                    onAction={async () => {
                      await Clipboard.copy(command);
                      await showToast({
                        style: Toast.Style.Success,
                        title: "Copied command",
                        message: command,
                      });
                    }}
                  />
                )}
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

function OpenOptions({ target, repo }: { target: OpenTarget; repo?: boolean }) {
  const ides = jetBrainsApps(target.applications);
  const terminal = target.applications.find(
    (app) => app.bundleId === "com.mitchellh.ghostty",
  );

  return (
    <>
      {/* Submenu items name only the app; the "Open in…" parent supplies the verb. */}
      <ActionPanel.Submenu title="Open in…" icon={Icon.AppWindow}>
        {editorNames
          .filter((editor) => editor !== target.defaultEditor)
          .map((editor) => (
            <Action
              key={editor}
              title={editorTitles[editor]}
              icon={Icon.Code}
              onAction={() => openIn(editor, target)}
            />
          ))}
        <Action
          title={terminal ? "Ghostty" : "Terminal"}
          icon={Icon.Terminal}
          onAction={() =>
            tryOpen(() => open(target.path, terminal ?? "com.apple.Terminal"))
          }
        />
        {ides.map((ide) =>
          repo ? (
            <Action
              key={ide.path}
              title={ide.name}
              icon={{ fileIcon: ide.path }}
              onAction={() => tryOpen(() => open(target.path, ide))}
            />
          ) : (
            <Action.Push
              key={ide.path}
              title={`${ide.name}…`}
              icon={{ fileIcon: ide.path }}
              target={<JetBrainsRepositories target={target} ide={ide} />}
            />
          ),
        )}
      </ActionPanel.Submenu>
      <Action.Push
        title="Work in…"
        icon={Icon.Stars}
        target={<WorkInAgentList target={target} />}
      />
      <Action.OpenWith path={target.path} title="Open with Another App" />
      <Action.CopyToClipboard content={target.path} title="Copy Path" />
    </>
  );
}

function NewStreamAction({
  settings,
  onChange,
}: {
  settings: Settings;
  onChange: Refresh;
}) {
  const { pop } = useNavigation();
  return (
    <Action.Push
      title="New Workstream"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={
        <NewStreamForm
          settings={settings}
          onDone={() => {
            onChange();
            pop();
          }}
        />
      }
    />
  );
}

function StreamControls({
  settings,
  name,
  leased,
  onChange,
  onRemove = onChange,
}: {
  settings: Settings;
  name: string;
  leased: boolean;
  onChange: Refresh;
  onRemove?: Refresh;
}) {
  const leaseAction = leased ? "release" : "claim";
  return (
    <ActionPanel.Section title="Workstream">
      {settings.showOwners && (
        <Action
          title={leased ? "Release Lease" : "Claim Workstream"}
          icon={leased ? Icon.LockUnlocked : Icon.Lock}
          onAction={() =>
            changeStream(
              settings,
              [leaseAction, ...ownerArgs(settings), "--", name],
              leased ? "Releasing lease…" : "Claiming workstream…",
              leased ? "Lease released" : "Workstream claimed",
              onChange,
            )
          }
        />
      )}
      <Action.Push
        title="Add Repository"
        icon={Icon.Plus}
        target={
          <AddRepositoryForm
            settings={settings}
            name={name}
            onDone={onChange}
          />
        }
      />
      <Action.Push
        title="Save as Template"
        icon={Icon.Bookmark}
        target={
          <SaveTemplateForm settings={settings} name={name} onDone={onChange} />
        }
      />
      <Action
        title="Remove Workstream"
        icon={Icon.Trash}
        style={Action.Style.Destructive}
        onAction={async () => {
          if (
            !(await confirmAlert({
              title: `Remove ${name}?`,
              message:
                "This removes the workstream directory and its clean checkouts, including ignored files. Git branches are kept.",
              primaryAction: {
                title: "Remove Workstream",
                style: Alert.ActionStyle.Destructive,
              },
            }))
          )
            return;
          await changeStream(
            settings,
            ["rm", ...ownerArgs(settings), "--", name],
            "Removing workstream…",
            "Workstream removed",
            onRemove,
          );
        }}
      />
    </ActionPanel.Section>
  );
}

function repoAccessories(repo: Repository): List.Item.Accessory[] {
  const accessories: List.Item.Accessory[] = [
    { text: isRepoActive(repo) ? "Active" : "Untouched" },
  ];
  if (repo.ahead || repo.behind)
    accessories.push({
      text: `↑${repo.ahead} ↓${repo.behind}`,
      tooltip: "Commits ahead and behind",
    });
  if (repo.dirty_count || repo.untracked_count) {
    accessories.push({
      tag: {
        value: `${repo.dirty_count} changed · ${repo.untracked_count} new`,
        color: Color.Orange,
      },
    });
  }
  if (repo.submodules !== "none")
    accessories.push({ text: `Submodules ${repo.submodules}` });
  return accessories;
}

async function checkPullRequests(settings: Settings, name: string) {
  const { repos } = await readStatus(settings, name);
  return fetchStreamPRs(repos);
}

const prTags = {
  merged: { value: "Merged", color: Color.Purple },
  open: { value: "Open", color: Color.Green },
  draft: { value: "Draft", color: Color.SecondaryText },
  closed: { value: "Closed", color: Color.Red },
  none: { value: "No PR", color: Color.SecondaryText },
  unavailable: { value: "Unavailable", color: Color.Orange },
};

function PullRequests({
  name,
  settings,
}: {
  name: string;
  settings: Settings;
}) {
  const { data, error, isLoading, revalidate } = usePromise(checkPullRequests, [
    settings,
    name,
  ]);
  const refresh = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      onAction={() => void revalidate()}
    />
  );
  const counts = data?.counts;
  const rollup =
    counts &&
    [
      `${counts.merged}/${data.repos.length} merged`,
      counts.open && `${counts.open} open`,
      counts.draft && `${counts.draft} draft`,
      counts.closed && `${counts.closed} closed`,
      counts.none && `${counts.none} no PR`,
      counts.unavailable && `${counts.unavailable} unavailable`,
    ]
      .filter(Boolean)
      .join(" · ");

  return (
    <List
      navigationTitle={`${name} Pull Requests`}
      isLoading={isLoading}
      searchBarPlaceholder="Search repositories and pull requests…"
    >
      <List.EmptyView
        title={
          error
            ? "Could Not Check Pull Requests"
            : isLoading
              ? "Checking Pull Requests"
              : "No Repositories"
        }
        description={error?.message}
        actions={<ActionPanel>{refresh}</ActionPanel>}
      />
      {data && !error && (
        <List.Section title={rollup}>
          {data.repos.map(({ repo, result }) => (
            <List.Item
              key={repo.alias}
              title={repo.alias}
              subtitle={
                "url" in result
                  ? `#${result.number} ${result.title}`
                  : repo.branch
              }
              keywords={[repo.branch, prTags[result.status].value]}
              icon={Icon.Code}
              accessories={[
                {
                  tag: prTags[result.status],
                  tooltip:
                    result.status === "unavailable"
                      ? result.message
                      : undefined,
                },
              ]}
              actions={
                <ActionPanel>
                  {"url" in result && (
                    <>
                      <Action.OpenInBrowser
                        title="Open Pull Request"
                        url={result.url}
                      />
                      <Action.CopyToClipboard
                        title="Copy Pull Request URL"
                        content={result.url}
                      />
                    </>
                  )}
                  {refresh}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}

function CheckPRsAction({
  name,
  settings,
}: {
  name: string;
  settings: Settings;
}) {
  return (
    <Action.Push
      title={
        // eslint-disable-next-line @raycast/prefer-title-case -- Keep the gh executable name lowercase.
        "Check PRs (gh)"
      }
      icon={Icon.Code}
      shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
      target={<PullRequests name={name} settings={settings} />}
    />
  );
}

function Repositories({
  name,
  path,
  settings,
  applications,
  onChange,
}: {
  name: string;
  path: string;
  settings: Settings;
  applications: Application[];
  onChange: Refresh;
}) {
  const { pop } = useNavigation();
  const { data, error, isLoading, revalidate } = usePromise(readStatus, [
    settings,
    name,
  ]);
  const refresh = () => {
    onChange();
    void revalidate();
  };
  const target = {
    path,
    defaultEditor: settings.editor ?? "vscode",
    applications,
    repos: async () => data?.repos.map((repo) => repo.path) ?? [],
    onOpened: (launcher: Launcher) =>
      recordVisit(settings, { name, path }, launcher),
  } satisfies OpenTarget;
  const controls = (
    <StreamControls
      settings={settings}
      name={name}
      leased={data?.lease !== null}
      onChange={refresh}
      onRemove={() => {
        onChange();
        pop();
      }}
    />
  );
  return (
    <List
      navigationTitle={name}
      searchBarPlaceholder="Search repositories…"
      isLoading={isLoading}
    >
      <List.EmptyView
        title={error ? "Could Not Read Workstream" : "No Repositories"}
        description={
          error?.message ?? "Add a repository or open the workstream folder."
        }
        actions={
          <ActionPanel>
            <PrimaryOpen target={target} />
            {!error && data && (
              <CheckPRsAction name={name} settings={settings} />
            )}
            {!error && data && controls}
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              onAction={refresh}
            />
          </ActionPanel>
        }
      />
      {data && (
        <List.Section
          title={
            !settings.showOwners
              ? "Repositories"
              : data.lease
                ? `Leased by ${data.lease.owner}`
                : "Idle"
          }
        >
          {data.repos.map((repo) => {
            const repoTarget = {
              path: repo.path,
              defaultEditor: target.defaultEditor,
              applications,
              onOpened: target.onOpened,
            };
            return (
              <List.Item
                key={repo.alias}
                title={repo.alias}
                subtitle={repo.branch}
                keywords={[repo.base_path, repo.path, repo.branch]}
                icon={Icon.Code}
                accessories={repoAccessories(repo)}
                actions={
                  <ActionPanel>
                    <PrimaryOpen target={repoTarget} />
                    <CheckPRsAction name={name} settings={settings} />
                    <OpenOptions target={repoTarget} repo />
                    {controls}
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      onAction={refresh}
                    />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}

// Workstream brand accent: the leased stream is the colored one in the logo.
const leaseColor = { light: "#0E9F8E", dark: "#2CC4B0" };

const submoduleColors = {
  clean: Color.SecondaryText,
  dirty: Color.Red,
  uninitialized: Color.Yellow,
} as const;

function RepositoryMetadata({ repo }: { repo: Repository }) {
  const changed = repo.dirty_count + repo.untracked_count > 0;
  return (
    <>
      <List.Item.Detail.Metadata.Label
        title={repo.alias}
        text={repo.branch}
        icon={Icon.Code}
      />
      <List.Item.Detail.Metadata.TagList title="">
        <List.Item.Detail.Metadata.TagList.Item
          text={
            changed
              ? `${repo.dirty_count}M · ${repo.untracked_count}U`
              : "Clean"
          }
          color={changed ? Color.Orange : Color.Green}
        />
        {(repo.ahead > 0 || repo.behind > 0) && (
          <List.Item.Detail.Metadata.TagList.Item
            text={`↑${repo.ahead} ↓${repo.behind}`}
            color={Color.Blue}
          />
        )}
        {repo.submodules !== "none" && (
          <List.Item.Detail.Metadata.TagList.Item
            text={`sub: ${repo.submodules}`}
            color={submoduleColors[repo.submodules]}
          />
        )}
        {!isRepoActive(repo) && (
          <List.Item.Detail.Metadata.TagList.Item
            text="Untouched"
            color={Color.SecondaryText}
          />
        )}
      </List.Item.Detail.Metadata.TagList>
    </>
  );
}

function StreamDetail({
  settings,
  summary,
}: {
  settings: Settings;
  summary: StreamListItem;
}) {
  const { data, isLoading, error } = usePromise(readStatus, [
    settings,
    summary.name,
  ]);
  const activeRepos = data
    ? (data.active_repos ?? summarizeActivity(data.repos))
    : summary.active_repos;
  const activity = activityLabel(
    data?.repos.length ?? summary.repo_count,
    activeRepos,
  );
  // Omitting markdown lets the metadata fill the whole pane.
  const markdown = error
    ? `**Could not inspect stream:** ${error.message}`
    : settings.showOwners && data?.lease?.note
      ? `> ${data.lease.note}`
      : undefined;
  // Fall back to the list summary until status loads.
  const leased = data ? data.lease !== null : summary.owner !== "idle";
  const clean = data
    ? data.repos.every(
        (repo) =>
          repo.dirty_count === 0 &&
          repo.untracked_count === 0 &&
          repo.submodules !== "dirty",
      )
    : summary.clean;

  return (
    <List.Item.Detail
      isLoading={isLoading}
      markdown={markdown}
      metadata={
        <List.Item.Detail.Metadata>
          {settings.showOwners && (
            <List.Item.Detail.Metadata.TagList title="Lease">
              <List.Item.Detail.Metadata.TagList.Item
                text={
                  data?.lease
                    ? `${data.lease.owner} · ${relativeTime(data.lease.claimed_at)}`
                    : leased
                      ? summary.owner
                      : "idle"
                }
                icon={leased ? Icon.Lock : Icon.LockUnlocked}
                color={leased ? leaseColor : Color.SecondaryText}
              />
            </List.Item.Detail.Metadata.TagList>
          )}
          <List.Item.Detail.Metadata.TagList title="Overview">
            {clean !== undefined && (
              <List.Item.Detail.Metadata.TagList.Item
                text={clean ? "Clean" : "Dirty"}
                color={clean ? Color.Green : Color.Orange}
              />
            )}
            <List.Item.Detail.Metadata.TagList.Item
              text={activity}
              color={activeRepos ? Color.Blue : Color.SecondaryText}
            />
          </List.Item.Detail.Metadata.TagList>
          <List.Item.Detail.Metadata.Label title="Path" text={summary.path} />
          {data && (
            <>
              <List.Item.Detail.Metadata.Separator />
              {data.repos.length === 0 ? (
                <List.Item.Detail.Metadata.Label
                  title="Repositories"
                  text="None"
                />
              ) : (
                data.repos.map((repo, index) => (
                  <Fragment key={repo.alias}>
                    {index > 0 && <List.Item.Detail.Metadata.Separator />}
                    <RepositoryMetadata repo={repo} />
                  </Fragment>
                ))
              )}
            </>
          )}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

export default function ListWorkstreams() {
  const settings = getPreferenceValues<Preferences>();
  const [showingDetail, setShowingDetail] = useState(false);
  const [selectedFilter, setFilter] = useState<StreamFilter>("all");
  const [detailRevision, setDetailRevision] = useState(0);
  const canFilterMine = settings.showOwners && Boolean(settings.owner?.trim());
  const filter =
    selectedFilter === "mine" && !canFilterMine ? "all" : selectedFilter;
  const {
    snapshot,
    error,
    isLoading,
    refresh: refreshStatus,
  } = useStreamSnapshot(settings);
  const { data: metadata, revalidate: refreshMetadata } = usePromise(
    listStreamMetadata,
    [settings],
    { onError: console.error },
  );
  const { data: applications } = usePromise(getApplications, []);
  const apps = applications ?? [];
  const allStreams = metadata
    ? mergeStreamStatus(metadata, snapshot?.streams)
    : (snapshot?.streams ?? []);
  const streams = useRankedStreams(
    settings,
    filterStreams(allStreams, filter, settings.owner),
  );
  const refresh = () => {
    setDetailRevision((revision) => revision + 1);
    void refreshMetadata();
    refreshStatus();
  };
  const emptyTitle = error
    ? metadata
      ? "Could Not Check Repository Status"
      : "Could Not List Workstreams"
    : filter === "all"
      ? "No Workstreams"
      : "No Matching Workstreams";
  const emptyActions = (
    <ActionPanel>
      <NewStreamAction settings={settings} onChange={refresh} />
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
      <Action
        title="Open Extension Preferences"
        icon={Icon.Gear}
        onAction={openExtensionPreferences}
      />
    </ActionPanel>
  );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showingDetail}
      searchBarPlaceholder="Search workstreams…"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter Workstreams"
          value={filter}
          onChange={(value) => setFilter(value as StreamFilter)}
        >
          <List.Dropdown.Item title="All Workstreams" value="all" />
          {settings.showOwners && (
            <>
              {canFilterMine && (
                <List.Dropdown.Item title="Mine" value="mine" />
              )}
              <List.Dropdown.Item title="Agents" value="agents" />
              <List.Dropdown.Item title="Idle" value="idle" />
            </>
          )}
          <List.Dropdown.Item title="Dirty" value="dirty" />
        </List.Dropdown>
      }
    >
      {error instanceof MissingCliError ? (
        <MissingCliEmptyView onRefresh={refresh} />
      ) : (
        (!isLoading || (metadata !== undefined && metadata.length === 0)) && (
          <List.EmptyView
            title={emptyTitle}
            description={error?.message}
            actions={emptyActions}
          />
        )
      )}
      {streams.map((summary) => {
        const target: OpenTarget = {
          path: summary.path,
          applications: apps,
          defaultEditor: settings.editor ?? "vscode",
          repos: async () => (await readPaths(settings, summary.name)).repos,
          onOpened: (launcher) => recordVisit(settings, summary, launcher),
        };
        return (
          <List.Item
            key={summary.name}
            title={summary.name}
            subtitle={showingDetail ? undefined : summary.path}
            icon={
              showingDetail && summary.clean !== undefined
                ? {
                    source: Icon.Folder,
                    tintColor: summary.clean ? Color.Green : Color.Orange,
                  }
                : Icon.Folder
            }
            keywords={settings.showOwners ? [summary.owner] : undefined}
            detail={
              showingDetail ? (
                <StreamDetail
                  key={detailRevision}
                  settings={settings}
                  summary={summary}
                />
              ) : undefined
            }
            accessories={
              showingDetail
                ? undefined
                : [
                    {
                      text: activityLabel(
                        summary.repo_count,
                        summary.active_repos,
                      ),
                    },
                    ...(settings.showOwners
                      ? [
                          {
                            text: summary.owner,
                            icon:
                              summary.owner === "idle"
                                ? Icon.LockUnlocked
                                : Icon.Lock,
                          },
                        ]
                      : []),
                    ...(summary.clean === undefined
                      ? []
                      : [
                          {
                            tag: {
                              value: summary.clean ? "Clean" : "Dirty",
                              color: summary.clean ? Color.Green : Color.Orange,
                            },
                          },
                        ]),
                  ]
            }
            actions={
              <ActionPanel>
                <PrimaryOpen target={target} />
                <Action
                  title={showingDetail ? "Hide Details" : "Show Details"}
                  icon={Icon.Sidebar}
                  shortcut={{ modifiers: ["cmd"], key: "i" }}
                  onAction={() => setShowingDetail((prev) => !prev)}
                />
                <Action.Push
                  title="Browse Repositories"
                  icon={Icon.List}
                  target={
                    <Repositories
                      name={summary.name}
                      path={summary.path}
                      settings={settings}
                      applications={apps}
                      onChange={refresh}
                    />
                  }
                />
                <CheckPRsAction name={summary.name} settings={settings} />
                <OpenOptions target={target} />
                <Action.CreateQuicklink
                  title="Create Quicklink"
                  quicklink={{
                    name: `Open ${summary.name}`,
                    link: createDeeplink({
                      command: "resume-workstream",
                      context: { stream: summary.name },
                    }),
                  }}
                />
                <Action.CopyToClipboard
                  title="Copy Path"
                  content={summary.path}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
                <StreamControls
                  settings={settings}
                  name={summary.name}
                  leased={summary.owner !== "idle"}
                  onChange={refresh}
                />
                <ActionPanel.Section>
                  <NewStreamAction settings={settings} onChange={refresh} />
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    onAction={refresh}
                  />
                  <Action
                    title="Open Extension Preferences"
                    icon={Icon.Gear}
                    onAction={openExtensionPreferences}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
