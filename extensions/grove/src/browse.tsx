import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import * as path from "node:path";
import { ReactNode, useMemo } from "react";
import { folderWithin, groupByRepo, plural, RepoGroup, WorktreeGroup } from "./core/browse";
import { OpenWithRule } from "./core/config";
import { branchDisplay, worktreeName } from "./core/git/location";
import { itemName } from "./core/index/snapshot";
import { launchContext, LaunchEnvironment } from "./core/launch/model";
import { planActions } from "./core/launch/planner";
import { ItemView } from "./core/present";
import { CommonActions, GroveEmptyView, ItemRow, PlannedAction, ProblemsSection } from "./ui/components";
import { useGrove } from "./ui/useGrove";

/** What the pushed lists need from the command that opened them. */
interface Shared {
  rules: readonly OpenWithRule[];
  environment: LaunchEnvironment;
  common: ReactNode;
}

/** Repos, then a repo's worktrees (main checkout first), then the items in one worktree. */
export default function BrowseCommand() {
  const grove = useGrove();
  const tree = useMemo(
    () => groupByRepo(grove.index.views, Object.values(grove.snapshot?.locations ?? {})),
    [grove.index, grove.snapshot],
  );
  const common = <CommonActions onRescan={grove.rescan} />;
  const shared: Shared = { rules: grove.config?.openWith ?? [], environment: grove.environment, common };

  return (
    <List isLoading={grove.isLoading} searchBarPlaceholder="Filter repos, worktrees and branches">
      <ProblemsSection problems={grove.problems} common={common} />
      <List.Section title="Repositories" subtitle={tree.repos.length.toLocaleString("en-US")}>
        {tree.repos.map((repo) => (
          <RepoRow key={repo.commonDir} repo={repo} shared={shared} />
        ))}
      </List.Section>
      {tree.outsideGit.length > 0 && (
        <List.Section title="Other">
          <List.Item
            id="not-in-git"
            title="Not in git"
            subtitle={`${plural(tree.outsideGit.length, "item")} in folders that are not git repos`}
            icon={Icon.Folder}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Show Items"
                  icon={Icon.List}
                  target={<OutsideGitView views={tree.outsideGit} shared={shared} />}
                />
                {common}
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      <GroveEmptyView grove={grove} noMatches="No matching repos" common={common} />
    </List>
  );
}

function RepoRow({ repo, shared }: { repo: RepoGroup; shared: Shared }) {
  const linked = repo.worktrees.filter((w) => w.location.kind === "linked").length;
  return (
    <List.Item
      id={repo.commonDir}
      title={repo.label}
      subtitle={repo.home}
      icon={Icon.Tree}
      keywords={repo.worktrees.flatMap((w) => [worktreeName(w.location), w.location.branch ?? ""]).filter(Boolean)}
      accessories={[
        ...(linked > 0 ? [{ tag: { value: plural(linked, "worktree"), color: Color.Blue } }] : []),
        { text: plural(repo.itemCount, "item") },
      ]}
      actions={
        <ActionPanel title={repo.label}>
          <Action.Push title="Show Worktrees" icon={Icon.List} target={<RepoView repo={repo} shared={shared} />} />
          {shared.common}
        </ActionPanel>
      }
    />
  );
}

function RepoView({ repo, shared }: { repo: RepoGroup; shared: Shared }) {
  return (
    <List navigationTitle={repo.label} searchBarPlaceholder={`Filter ${repo.name}'s worktrees and branches`}>
      {repo.worktrees.map((worktree) => (
        <WorktreeRow key={worktree.location.worktreeRoot} repo={repo} worktree={worktree} shared={shared} />
      ))}
    </List>
  );
}

function WorktreeRow({ repo, worktree, shared }: { repo: RepoGroup; worktree: WorktreeGroup; shared: Shared }) {
  const { location } = worktree;
  const root = location.worktreeRoot;
  const name = worktreeName(location);
  // The folder's own actions; "Open" would only repeat "Open Worktree in Explorer/Finder".
  const actions = planActions(launchContext({ path: root, kind: "folder" }, location), [], shared.environment).filter(
    (a) => a.kind !== "open",
  );
  return (
    <List.Item
      id={root}
      title={name}
      subtitle={root}
      icon={{ fileIcon: root }}
      keywords={location.branch ? [location.branch] : []}
      accessories={[
        { text: plural(worktree.items.length, "item") },
        { tag: { value: branchDisplay(location), color: Color.Purple }, tooltip: "Branch" },
        location.kind === "main"
          ? { tag: { value: "main", color: Color.Green }, tooltip: "The main checkout" }
          : { tag: { value: "worktree", color: Color.Blue }, tooltip: "A linked worktree" },
      ]}
      actions={
        <ActionPanel title={name}>
          <Action.Push
            title="Show Items"
            icon={Icon.List}
            target={<WorktreeView repo={repo} worktree={worktree} shared={shared} />}
          />
          <ActionPanel.Section>
            {actions.map((action, i) => (
              <PlannedAction key={i} action={action} />
            ))}
          </ActionPanel.Section>
          {shared.common}
        </ActionPanel>
      }
    />
  );
}

function WorktreeView({ repo, worktree, shared }: { repo: RepoGroup; worktree: WorktreeGroup; shared: Shared }) {
  const root = worktree.location.worktreeRoot;
  return (
    <List navigationTitle={`${repo.name} · ${worktreeName(worktree.location)}`} searchBarPlaceholder="Filter items">
      {worktree.items.map((view) => {
        const folder = folderWithin(view, root);
        return (
          <ItemRow
            key={view.item.path}
            view={view}
            title={itemName(view.item)}
            subtitle={folder}
            keywords={folder ? folder.split(/[\\/]/) : []}
            showLocation={false}
            {...shared}
          />
        );
      })}
      <List.EmptyView
        icon={Icon.Folder}
        title={worktree.items.length > 0 ? "No matching items" : "Nothing indexed in this worktree"}
      />
    </List>
  );
}

function OutsideGitView({ views, shared }: { views: ItemView[]; shared: Shared }) {
  return (
    <List navigationTitle="Not in git" searchBarPlaceholder="Filter items">
      {views.map((view) => {
        const folder = path.dirname(view.item.path);
        return (
          <ItemRow
            key={view.item.path}
            view={view}
            title={itemName(view.item)}
            subtitle={folder}
            keywords={folder.split(/[\\/]/).filter(Boolean)}
            showLocation={false}
            {...shared}
          />
        );
      })}
    </List>
  );
}
