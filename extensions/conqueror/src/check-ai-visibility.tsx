import { Action, ActionPanel, Detail, Icon, LaunchProps } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { AiSearchVisibility, getAiSearchVisibility } from "./lib/api";
import { formatNumber } from "./lib/format";
import { projectLabel, useProjects } from "./lib/projects";

export default function Command(props: LaunchProps<{ arguments: Arguments.CheckAiVisibility }>) {
  const brand = props.arguments.brand.trim();
  const competitors = (props.arguments.competitors ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
    .slice(0, 5);
  const { projects, project, isLoading: projectsLoading, error: projectsError, setSelectedId } = useProjects();
  const { data, isLoading, error } = useCachedPromise(getAiSearchVisibility, [project?.id ?? "", brand, competitors], {
    execute: Boolean(project) && brand.length > 0,
  });

  const loadError = projectsError ?? error;
  const markdown = loadError
    ? `# Something went wrong\n\n${loadError.message}`
    : !projectsLoading && projects.length === 0
      ? "# No projects yet\n\nCreate a project in Conqueror first, then run this command again."
      : data
        ? toMarkdown(data)
        : `# ${brand}\n\nChecking ChatGPT and Google AI Overviews...`;

  return (
    <Detail
      isLoading={projectsLoading || isLoading}
      navigationTitle={`AI visibility for ${brand}`}
      markdown={markdown}
      metadata={
        data ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Total Mentions" text={formatNumber(data.totalMentions)} />
            <Detail.Metadata.Label title="AI Search Volume" text={formatNumber(data.totalAiSearchVolume)} />
            <Detail.Metadata.Label title="Looked Up As" text={`${data.detectedTargetType}: ${data.resolvedTarget}`} />
            <Detail.Metadata.Label title="Market" text="United States, English" />
            {project && <Detail.Metadata.Label title="Project" text={projectLabel(project)} />}
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          {project && (
            <Action.OpenInBrowser
              title="Open in Conqueror"
              url={`${project.url.replace(/\/+$/, "")}/brand-lookup?q=${encodeURIComponent(brand)}`}
            />
          )}
          {data && <Action.CopyToClipboard title="Copy Report" content={toMarkdown(data)} />}
          {projects.length > 1 && (
            <ActionPanel.Submenu title="Change Project" icon={Icon.Folder}>
              {projects.map((item) => (
                <Action key={item.id} title={projectLabel(item)} onAction={() => setSelectedId(item.id)} />
              ))}
            </ActionPanel.Submenu>
          )}
        </ActionPanel>
      }
    />
  );
}

function toMarkdown(data: AiSearchVisibility): string {
  const lines = [`# ${data.query}`, ""];
  if (!data.hasData) {
    lines.push("No mentions found in ChatGPT or Google AI Overviews yet.");
    return lines.join("\n");
  }
  lines.push(
    "## By Platform",
    "",
    "| Platform | Mentions | AI Search Volume |",
    "| --- | ---: | ---: |",
    ...data.perPlatform.map(
      (row) =>
        `| ${platformName(row.platform)} | ${formatNumber(row.mentions)} | ${formatNumber(row.aiSearchVolume)} |`,
    ),
  );
  if (data.shareOfVoice && data.shareOfVoice.entries.length > 0) {
    lines.push(
      "",
      "## Share of Voice",
      "",
      "| Brand | Mentions | Share |",
      "| --- | ---: | ---: |",
      ...data.shareOfVoice.entries.map(
        (entry) =>
          `| ${entry.isTarget ? `**${entry.label}**` : entry.label} | ${formatNumber(entry.mentions)} | ${
            entry.sharePct !== null ? `${entry.sharePct.toFixed(1)}%` : "–"
          } |`,
      ),
    );
  }
  return lines.join("\n");
}

function platformName(platform: string): string {
  if (platform === "chat_gpt") return "ChatGPT";
  if (platform === "google") return "Google AI Overviews";
  return platform;
}
