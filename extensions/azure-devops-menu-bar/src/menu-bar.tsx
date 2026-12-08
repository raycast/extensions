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
import { actionStates } from "./azure/pipelines.ts";
import { groupReviewsByRepository, matchesReviewVisibility } from "./azure/reviews.ts";
import { newReviewBadge, reviewBadges } from "./review-votes.ts";
import { statusIcon, useReviewVisibility, useMonitor } from "./ui.tsx";

export default function MenuBar() {
  const background = environment.launchType === LaunchType.Background;
  const { snapshot, loading, problem, openReview } = useMonitor(background ? "background" : "menu");
  const { visibility, toggles } = useReviewVisibility();
  const requests = snapshot?.rows.filter((row) => actionStates.has(row.state) && row.kind !== "Pipeline") ?? [];
  const reviews = snapshot?.reviews.filter((pr) => matchesReviewVisibility(pr, visibility)) ?? [];
  const newReviews = new Set(snapshot?.newReviewKeys);
  const reviewCount = reviews.length;
  const badge = snapshot ? `${reviewCount}·${requests.length}` : "-·-";
  const syncTitle = loading
    ? "Syncing..."
    : snapshot
      ? `Synced ${new Date(snapshot.updated).toLocaleString()}`
      : "Azure DevOps";
  async function browse(name: "pull-requests" | "pipelines", title: string) {
    try {
      await launchCommand({ name, type: LaunchType.UserInitiated });
    } catch (error) {
      await showFailureToast(error, { title: `Could Not Open ${title}` });
    }
  }
  return (
    <MenuBarExtra
      title={badge}
      isLoading={loading}
      tooltip="Azure DevOps: visible pull requests · pipeline approvals and requests"
    >
      <MenuBarExtra.Section title={syncTitle}>
        {problem && <MenuBarExtra.Item icon={Icon.ExclamationMark} title={problem} />}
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
          {toggles.map(({ key, title, onAction }) => (
            <MenuBarExtra.Item key={key} title={title} onAction={onAction} />
          ))}
        </MenuBarExtra.Submenu>
      </MenuBarExtra.Section>
      {snapshot && (
        <>
          <MenuBarExtra.Section title={`Pipeline Approvals & Requests (${requests.length})`}>
            {requests.map((row) => (
              <MenuBarExtra.Item
                key={row.key}
                title={`${row.title} — ${row.state}`}
                subtitle={row.check}
                icon={statusIcon(row)}
                onAction={() => open(row.url)}
              />
            ))}
          </MenuBarExtra.Section>
          <MenuBarExtra.Section title={`Pull Requests (${reviewCount})`}>
            {groupReviewsByRepository(reviews).map((repository) => (
              <MenuBarExtra.Submenu
                key={repository.id}
                title={`${repository.name} (${repository.reviews.length})${repository.reviews.some((pr) => newReviews.has(pr.key)) ? ` ${newReviewBadge.icon}` : ""}`}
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
            ))}
          </MenuBarExtra.Section>
        </>
      )}
      <MenuBarExtra.Section title="Settings and Capabilities">
        {snapshot?.notes.map((note) => (
          <MenuBarExtra.Item key={note} title={note} />
        ))}
        {snapshot && (
          <MenuBarExtra.Item title="Open Project in Azure DevOps" onAction={() => open(snapshot.projectUrl)} />
        )}
        <MenuBarExtra.Item icon={Icon.Gear} title="Open Extension Preferences" onAction={openExtensionPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
