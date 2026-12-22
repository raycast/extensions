import { getPreferenceValues, Icon, List } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { useGitRepository } from "./hooks/useGitRepository";
import { useRepositoriesList } from "./hooks/useRepositoriesList";
import { BranchesView } from "./components/views/BranchesView";
import { StatusView } from "./components/views/StatusView";
import { CommitsView } from "./components/views/CommitsView";
import { StashesView } from "./components/views/StashesView";
import FilesView from "./components/views/FilesView";
import { useEffect, useState } from "react";
import { useGitBranches } from "./hooks/useGitBranches";
import { useGitCommits } from "./hooks/useGitCommits";
import { useGitStash } from "./hooks/useGitStash";
import { useGitStatus } from "./hooks/useGitStatus";
import {
  GitView,
  BranchesState,
  StatusState,
  Stash,
  Commit,
  ListPagination,
  DetachedHead,
  Tag,
  Submodule,
  Branch,
  Remote,
  RemoteProvider,
  Preferences,
  Worktree,
} from "./types";
import { useGitRemotes } from "./hooks/useGitRemotes";
import RemotesView from "./components/views/RemotesView";
import TagsView from "./components/views/TagsView";
import { useGitSubmodules } from "./hooks/useGitSubmodules";
import { GitManager } from "./utils/git-manager";
import { useGitTags } from "./hooks/useGitTags";
import SubmodulesView from "./components/views/SubmodulesView";
import { useGitWorktrees } from "./hooks/useGitWorktrees";
import WorktreesView from "./components/views/WorktreesView";

interface Arguments {
  path: string;
  currentView?: GitView;
  shouldSaveVisit?: boolean;
}

export type BranchFilter =
  | { kind: "all" }
  | { kind: "current"; upstream: boolean }
  | { kind: "branch"; value: Pick<Branch, "name" | "type" | "remote"> };

export type SelectedBranch = ({ kind: "branch" } & Branch) | ({ kind: "detached" } & DetachedHead);

export type RepositoryContext = {
  gitManager: GitManager;
  remotes: {
    data: Record<string, Remote>;
    isLoading: boolean;
    revalidate: () => void;
    providerOverrides: Record<string, RemoteProvider>;
    addProviderOverride: (provider: RemoteProvider, url: string) => void;
  };
  branches: {
    data: BranchesState;
    isLoading: boolean;
    error: Error | undefined;
    revalidate: () => void;
  };
  tags: {
    data: Tag[];
    isLoading: boolean;
    error: Error | undefined;
    revalidate: () => void;
  };
  commits: {
    data: Commit[];
    selectedBranch?: SelectedBranch;
    filter: BranchFilter;
    searchText: string;
    isLoading: boolean;
    error: Error | undefined;
    pagination: ListPagination | undefined;
    setFilter: (filter: BranchFilter) => void;
    setSearchText: (text: string) => void;
    revalidate: () => void;
  };
  stashes: {
    data: Stash[];
    isLoading: boolean;
    error: Error | undefined;
    revalidate: () => void;
  };
  status: {
    data: StatusState;
    isLoading: boolean;
    error: Error | undefined;
    revalidate: () => void;
  };
  submodules: {
    data: Submodule[];
    isLoading: boolean;
    error: Error | undefined;
    revalidate: () => void;
  };
  worktrees: {
    data: Worktree[];
    isLoading: boolean;
    error: Error | undefined;
    revalidate: () => void;
    /** Whether the worktree is the one opened in this command. */
    isOpened: (worktree: Worktree) => boolean;
    /** Returns the worktree the given branch is checked out in, excluding the opened one. */
    attachedTo: (branchName: string) => Worktree | undefined;
  };
};

export type NavigationContext = {
  currentView: GitView;
  navigateTo: (destination: GitView) => void;
  switchTo: (repositoryPath: string) => void;
};

/** Views the command can render. A cached value from an older version may not be one of them. */
const GIT_VIEWS: GitView[] = [
  "branches",
  "status",
  "commits",
  "files",
  "stashes",
  "remotes",
  "submodules",
  "tags",
  "worktrees",
];

export default function OpenRepository({ arguments: args }: { arguments: Arguments }) {
  const preferences = getPreferenceValues<Preferences>();
  const [storedView, setCurrentView] = args.currentView
    ? useState<GitView>(args.currentView)
    : preferences.initialTab === "recent"
      ? useCachedState<GitView>("git-current-view", "branches")
      : useState<GitView>(preferences.initialTab as GitView);

  // Normalize an unknown cached view here, so the dropdown always has a matching item
  const currentView = GIT_VIEWS.includes(storedView) ? storedView : "branches";

  // The parent resolves the last visited repository after the stored list loads, so the path must
  // follow `args.path` instead of being captured once on mount. A repository picked inside the view
  // overrides it until the command closes.
  const [switchedPath, setSwitchedPath] = useState<string | null>(null);
  const repositoryPath = switchedPath ?? args.path;

  // Hook for working with a Git repository (synchronous validation)
  const { gitManager, error } = useGitRepository(repositoryPath);

  // Hook for managing recent repositories
  const { visitRepository } = useRepositoriesList();

  // Add repository to recent cache when successfully opened
  useEffect(() => {
    if (gitManager && repositoryPath && args.shouldSaveVisit !== false) {
      visitRepository(repositoryPath);
    }
  }, [repositoryPath, visitRepository, args.shouldSaveVisit]);

  // Validation error state
  if (error || !gitManager) {
    return (
      <List navigationTitle="Git Repository">
        <List.EmptyView
          title="Error opening repository"
          description={error?.message || "Unknown error"}
          icon={Icon.ExclamationMark}
        />
      </List>
    );
  }

  // The data hooks live in a child component. The path can change after mount, so keeping them here
  // would change the hook count when an invalid path is replaced by a valid one.
  return (
    <RepositoryView
      gitManager={gitManager}
      currentView={currentView}
      navigateTo={setCurrentView}
      switchTo={setSwitchedPath}
    />
  );
}

/**
 * Renders the selected view for a validated repository.
 * Mounted only once a repository is valid, so the data hooks always run the same number of times.
 */
function RepositoryView({
  gitManager,
  currentView,
  navigateTo,
  switchTo,
}: {
  gitManager: GitManager;
  currentView: GitView;
  navigateTo: (destination: GitView) => void;
  switchTo: (repositoryPath: string) => void;
}) {
  // Shared data hooks lifted to the top-level to persist across view switches
  const remotesContext = useGitRemotes(gitManager);
  const submodulesContext = useGitSubmodules(gitManager);
  const branchesContext = useGitBranches(gitManager);
  const tagsContext = useGitTags(gitManager);
  const commitsContext = useGitCommits(gitManager, branchesContext.data);
  const stashesContext = useGitStash(gitManager);
  const statusContext = useGitStatus(gitManager);
  const worktreesContext = useGitWorktrees(gitManager);

  const rootContext: RepositoryContext & NavigationContext = {
    gitManager,
    remotes: remotesContext,
    submodules: submodulesContext,
    worktrees: worktreesContext,
    branches: branchesContext,
    commits: commitsContext,
    stashes: stashesContext,
    status: statusContext,
    tags: tagsContext,
    currentView,
    navigateTo,
    switchTo,
  };

  // Render the corresponding view
  switch (currentView) {
    case "status":
      return <StatusView {...rootContext} />;
    case "commits":
      return <CommitsView {...rootContext} />;
    case "branches":
      return <BranchesView {...rootContext} />;
    case "tags":
      return <TagsView {...rootContext} />;
    case "remotes":
      return <RemotesView {...rootContext} />;
    case "submodules":
      return <SubmodulesView {...rootContext} />;
    case "worktrees":
      return <WorktreesView {...rootContext} />;
    case "stashes":
      return <StashesView {...rootContext} />;
    case "files":
      return <FilesView {...rootContext} />;
    default:
      // Unreachable: the parent normalizes the view. Kept so the switch always returns a view.
      return <BranchesView {...rootContext} />;
  }
}
