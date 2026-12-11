import {
  Clipboard,
  environment,
  Icon,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  open,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { actionStates, pipelineMenuRows } from "./pipeline-state.ts";
import { groupReviewsByRepository, matchesReviewVisibility } from "./azure/reviews.ts";
import { newReviewBadge, reviewBadges } from "./review-votes.ts";
import { useFavoriteRepositories } from "./hooks/use-favorite-repositories.ts";
import { useMonitor } from "./hooks/use-monitor.ts";
import { usePipelineVisibility, useReviewVisibility } from "./hooks/use-visibility.ts";
import { statusIcon } from "./ui.tsx";

export default function MenuBar() {
  const background = environment.launchType === LaunchType.Background;
  const { snapshot, loading, problem, openReview } = useMonitor(background ? "background" : "menu");
  const { visibility, toggles } = useReviewVisibility();
  const { includeApproved, toggle: pipelineToggle } = usePipelineVisibility();
  const {
    favorites,
    initialized: favoritesInitialized,
    loading: favoritesLoading,
    problem: favoritesProblem,
  } = useFavoriteRepositories();
  const showRepositories = favoritesInitialized || (!favoritesLoading && Boolean(favoritesProblem));
  const requests = snapshot?.rows.filter((row) => actionStates.has(row.state) && row.kind !== "Pipeline") ?? [];
  const pipelines = pipelineMenuRows(snapshot?.rows ?? [], includeApproved);
  const reviews = snapshot?.reviews.filter((pr) => matchesReviewVisibility(pr, visibility)) ?? [];
  const repositories = groupReviewsByRepository(reviews, favorites);
  const [first = [], second = []] = [
    repositories.filter((repo) => favorites.includes(repo.id)),
    repositories.filter((repo) => !favorites.includes(repo.id)),
  ].filter((group) => group.length > 0);
  const newReviews = new Set(snapshot?.newReviewKeys);
  const reviewCount = reviews.length;
  const badge = snapshot ? `${reviewCount}·${requests.length}` : "-·-";
  const syncTitle = loading
    ? "Syncing..."
    : snapshot
      ? `Synced ${new Date(snapshot.updated).toLocaleString()}`
      : "Azure DevOps";
  async function browse(name: "pull-requests" | "pipelines", title: string, view?: "favorites") {
    try {
      await launchCommand({ name, type: LaunchType.UserInitiated, ...(view && { context: { view } }) });
    } catch (error) {
      await showFailureToast(error, { title: `Could Not Open ${title}` });
    }
  }
  function repositoryItem(repository: (typeof repositories)[number]) {
    return (
      <MenuBarExtra.Submenu
        key={repository.id}
        title={`${favorites.includes(repository.id) ? "⭐ " : ""}${repository.name} (${repository.reviews.length})${repository.reviews.some((pr) => newReviews.has(pr.key)) ? ` ${newReviewBadge.icon}` : ""}`}
      >
        {repository.reviews.map((pr) => {
          const badges = reviewBadges(pr, newReviews.has(pr.key));
          return (
            <MenuBarExtra.Item
              key={pr.key}
              title={[pr.title, ...badges.map(({ icon }) => icon)].join(" ")}
              tooltip={badges.map(({ label }) => label).join(", ")}
              onAction={() => openReview(pr)}
            />
          );
        })}
      </MenuBarExtra.Submenu>
    );
  }
  return (
    <MenuBarExtra
      title={badge}
      isLoading={loading || favoritesLoading}
      tooltip="Azure DevOps: visible pull requests · pipeline approvals and requests"
    >
      <MenuBarExtra.Section title={syncTitle}>
        {problem && <MenuBarExtra.Item icon={Icon.ExclamationMark} title={problem} />}
        {favoritesProblem && <MenuBarExtra.Item icon={Icon.ExclamationMark} title={favoritesProblem} />}
        {problem && (
          <MenuBarExtra.Item
            icon={Icon.Clipboard}
            title="Copy Refresh Error"
            onAction={() => Clipboard.copy(problem)}
          />
        )}
        <MenuBarExtra.Item
          icon={Icon.Code}
          title="Browse Pull Requests"
          onAction={() => browse("pull-requests", "Pull Requests")}
        />
        <MenuBarExtra.Item
          icon={Icon.List}
          title="Browse Pipelines"
          onAction={() => browse("pipelines", "Pipelines")}
        />
        <MenuBarExtra.Submenu title="Filters" icon={Icon.Filter}>
          {[...toggles, pipelineToggle].map(({ key, title, onAction }) => (
            <MenuBarExtra.Item key={key} title={title} onAction={onAction} />
          ))}
        </MenuBarExtra.Submenu>
      </MenuBarExtra.Section>
      {snapshot && (
        <MenuBarExtra.Section title={`Pipeline Runs, Approvals & Requests (${pipelines.length})`}>
          {pipelines.map((row) => (
            <MenuBarExtra.Item
              key={row.key}
              title={`${row.title} — ${row.state}`}
              subtitle={[
                row.check,
                row.approvedByMe ? `${actionStates.has(row.state) ? "✅ " : ""}Approved by you` : undefined,
              ]
                .filter(Boolean)
                .join(" · ")}
              icon={statusIcon(row)}
              onAction={() => open(row.url)}
            />
          ))}
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section title={`Pull Requests (${reviewCount})`}>
        <MenuBarExtra.Item
          title="Manage Favorites…"
          onAction={() => browse("pull-requests", "Favorite Repositories", "favorites")}
        />
        {showRepositories && first.map(repositoryItem)}
      </MenuBarExtra.Section>
      {showRepositories && second.length > 0 && (
        <MenuBarExtra.Section>{second.map(repositoryItem)}</MenuBarExtra.Section>
      )}
      {showRepositories && (
        <MenuBarExtra.Section title="Settings and Capabilities">
          {snapshot?.notes.map((note) => (
            <MenuBarExtra.Item key={note} title={note} />
          ))}
          {snapshot && (
            <MenuBarExtra.Item title="Open Project in Azure DevOps" onAction={() => open(snapshot.projectUrl)} />
          )}
          <MenuBarExtra.Item icon={Icon.Gear} title="Open Extension Preferences" onAction={openExtensionPreferences} />
        </MenuBarExtra.Section>
      )}
    </MenuBarExtra>
  );
}
