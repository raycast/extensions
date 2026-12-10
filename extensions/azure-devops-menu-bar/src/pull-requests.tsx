import { Action, ActionPanel, Icon, List, type LaunchProps } from "@raycast/api";
import { useState } from "react";
import { groupReviewsByRepository, matchesReviewVisibility, requiredChecksUnavailable } from "./azure/reviews.ts";
import { reviewBadges, voteState } from "./review-votes.ts";
import FavoriteRepositories from "./favorite-repositories.tsx";
import { useFavoriteRepositories } from "./hooks/use-favorite-repositories.ts";
import { useMonitor } from "./hooks/use-monitor.ts";
import { useReviewVisibility } from "./hooks/use-visibility.ts";
import {
  ageFacet,
  branchName,
  CoreActions,
  distinct,
  FilterList,
  matchesAge,
  matchesSearch,
  reviewLabel,
  useFilters,
} from "./ui.tsx";

export default function PullRequests(props: LaunchProps<{ launchContext: { view?: string } }>) {
  return props.launchContext?.view === "favorites" ? <FavoriteRepositories /> : <PullRequestList />;
}

function PullRequestList() {
  const { filters, change, selected } = useFilters();
  const { snapshot, loading, run, problem, markReviewOpened } = useMonitor();
  const { visibility, toggles } = useReviewVisibility(filters.draft, () => change("draft", ""));
  const { favorites, loading: favoritesLoading, problem: favoritesProblem } = useFavoriteRepositories();
  const [search, setSearch] = useState("");
  const reviews = snapshot?.reviews ?? [];
  const newReviews = new Set(snapshot?.newReviewKeys);
  const facets = [
    { key: "repo", title: "Repository", values: distinct(reviews.map((pr) => pr.repository)) },
    { key: "requirement", title: "Reviewer Requirement", values: ["Required", "Optional"] },
    { key: "assignment", title: "Assignment", values: ["Direct", "Group"] },
    { key: "vote", title: "Review Vote", values: [-10, -5, 0, 5, 10].map((vote) => voteState(vote).label) },
    { key: "draft", title: "Readiness", values: ["Draft", "Ready"] },
    ageFacet,
  ];
  const rows = reviews.filter(
    (pr) =>
      (!filters.repo || pr.repository === filters.repo) &&
      matchesReviewVisibility(pr, visibility) &&
      (!filters.draft || (pr.draft ? "Draft" : "Ready") === filters.draft) &&
      matchesAge(pr.date, filters.age) &&
      pr.assignments.some(
        (a) =>
          (!filters.requirement || (a.required ? "Required" : "Optional") === filters.requirement) &&
          (!filters.assignment || (a.kind === "direct" ? "Direct" : "Group") === filters.assignment) &&
          (!filters.vote || voteState(a.vote).label === filters.vote),
      ) &&
      matchesSearch(search, pr.title, pr.repository, pr.source, pr.target, pr.author, reviewLabel(pr)),
  );
  const core = (
    <>
      <CoreActions run={() => void run()} project={snapshot?.projectUrl} reset={() => change("", "")} />
      <ActionPanel.Submenu title="Filters" icon={Icon.Filter}>
        {toggles.map(({ key, title, onAction }) => (
          <Action key={key} title={title} icon={Icon.Filter} onAction={onAction} />
        ))}
      </ActionPanel.Submenu>
    </>
  );
  return (
    <List
      isLoading={loading || favoritesLoading}
      filtering={false}
      onSearchTextChange={setSearch}
      searchBarPlaceholder="Search pull requests"
      searchBarAccessory={<FilterList filters={filters} selected={selected} facets={facets} change={change} />}
    >
      <List.EmptyView
        icon={Icon.Code}
        title={problem ? "Pull Requests Unavailable" : "No Matching Pull Requests"}
        description={problem ?? "Try another filter or wait for a reviewer assignment."}
        actions={<ActionPanel>{core}</ActionPanel>}
      />
      {problem && (
        <List.Section title={problem}>
          <List.Item
            title="Refresh Status"
            icon={Icon.ExclamationMark}
            actions={
              <ActionPanel>
                {core}
                <Action.CopyToClipboard title="Copy Refresh Error" content={problem} />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      {favoritesProblem && (
        <List.Section title="Favorite Repositories">
          <List.Item title={favoritesProblem} icon={Icon.ExclamationMark} actions={<ActionPanel>{core}</ActionPanel>} />
        </List.Section>
      )}
      {snapshot?.notes.includes(requiredChecksUnavailable) && (
        <List.Section title="Required PR Checks">
          <List.Item title={requiredChecksUnavailable} icon={Icon.Info} actions={<ActionPanel>{core}</ActionPanel>} />
        </List.Section>
      )}
      {groupReviewsByRepository(rows, favorites).map((repository) => (
        <List.Section
          key={repository.id}
          title={`${favorites.includes(repository.id) ? "⭐ " : ""}${repository.name}`}
          subtitle={`${repository.reviews.length}`}
        >
          {repository.reviews.map((pr) => (
            <List.Item
              key={pr.key}
              title={pr.title}
              icon={Icon.Code}
              accessories={[
                ...reviewBadges(pr, newReviews.has(pr.key)).map(({ icon, label }) => ({
                  text: icon,
                  tooltip: label,
                })),
                { tag: pr.draft ? "Draft" : "Ready", tooltip: `${branchName(pr.source)} → ${branchName(pr.target)}` },
              ]}
              actions={
                <ActionPanel>
                  <Action.OpenInBrowser
                    title="Review in Azure DevOps"
                    url={pr.url}
                    onOpen={() => void markReviewOpened(pr.key)}
                  />
                  {core}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
