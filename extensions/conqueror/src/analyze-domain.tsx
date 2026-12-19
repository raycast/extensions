import { Action, ActionPanel, Icon, LaunchProps, List, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getDomainOverview, getRankedKeywords, RankedKeyword } from "./lib/api";
import { cleanDomain, formatNumber, toCsv } from "./lib/format";
import { ProjectDropdown, useProjects } from "./lib/projects";
import { ErrorEmptyView, metricAccessories, NoProjectsEmptyView } from "./lib/views";
import { BacklinksList } from "./components/backlinks-list";
import { SerpList } from "./components/serp-list";

export default function Command(props: LaunchProps<{ arguments: Arguments.AnalyzeDomain }>) {
  const domain = cleanDomain(props.arguments.domain);
  const { projects, project, isLoading: projectsLoading, error: projectsError, setSelectedId } = useProjects();
  const ready = Boolean(project) && domain.length > 0;
  const overview = useCachedPromise(getDomainOverview, [project?.id ?? "", domain], { execute: ready });
  const ranked = useCachedPromise(getRankedKeywords, [project?.id ?? "", domain, 50], { execute: ready });

  const loadError = projectsError ?? overview.error;
  const keywords = ranked.data?.keywords ?? [];
  const metrics = [
    { title: "Organic Traffic", value: overview.data?.organicTraffic, icon: Icon.TwoPeople },
    { title: "Organic Keywords", value: overview.data?.organicKeywords, icon: Icon.MagnifyingGlass },
    { title: "Backlinks", value: overview.data?.backlinks, icon: Icon.Link },
    { title: "Referring Domains", value: overview.data?.referringDomains, icon: Icon.Globe },
  ].filter((metric) => typeof metric.value === "number");

  return (
    <List
      isLoading={projectsLoading || overview.isLoading || ranked.isLoading}
      navigationTitle={domain}
      searchBarPlaceholder="Filter ranked keywords"
      searchBarAccessory={<ProjectDropdown projects={projects} project={project} onChange={setSelectedId} />}
    >
      {loadError ? (
        <ErrorEmptyView error={loadError} />
      ) : !projectsLoading && projects.length === 0 ? (
        <NoProjectsEmptyView />
      ) : (
        <>
          <List.Section title="Overview" subtitle={domain}>
            {overview.data &&
              metrics.map((metric) => (
                <List.Item
                  key={metric.title}
                  icon={metric.icon}
                  title={metric.title}
                  accessories={[{ text: formatNumber(metric.value) }]}
                  actions={
                    <ActionPanel>
                      {project && (
                        <Action.Push
                          title="Show Backlinks"
                          icon={Icon.Link}
                          target={<BacklinksList projectId={project.id} target={domain} />}
                        />
                      )}
                      <Action.OpenInBrowser title="Open Website" url={`https://${domain}`} />
                    </ActionPanel>
                  }
                />
              ))}
          </List.Section>
          <List.Section
            title="Ranked Keywords"
            subtitle={
              ranked.data?.totalCount ? `top ${keywords.length} of ${formatNumber(ranked.data.totalCount)}` : undefined
            }
          >
            {keywords.map((keyword, index) => (
              <RankedKeywordItem
                key={`${keyword.keyword}-${index}`}
                keyword={keyword}
                keywords={keywords}
                projectId={project?.id}
              />
            ))}
          </List.Section>
        </>
      )}
    </List>
  );
}

function RankedKeywordItem(props: {
  keyword: RankedKeyword;
  keywords: RankedKeyword[];
  projectId: string | undefined;
}) {
  const { keyword, keywords, projectId } = props;
  return (
    <List.Item
      title={keyword.keyword}
      subtitle={keyword.url ? pathOf(keyword.url) : undefined}
      accessories={[
        { text: keyword.rank !== null ? `#${keyword.rank}` : undefined, tooltip: "Google position" },
        ...metricAccessories({ volume: keyword.volume, cpc: keyword.cpc }),
      ]}
      actions={
        <ActionPanel>
          {keyword.url && <Action.OpenInBrowser title="Open Ranking Page" url={keyword.url} />}
          {projectId && (
            <Action.Push
              title="Show Google Results"
              icon={Icon.List}
              target={<SerpList projectId={projectId} keyword={keyword.keyword} />}
            />
          )}
          <Action.CopyToClipboard title="Copy Keyword" content={keyword.keyword} />
          <Action.CopyToClipboard
            title="Copy All as CSV"
            shortcut={Keyboard.Shortcut.Common.Copy}
            content={toCsv(keywords, ["keyword", "rank", "volume", "cpc", "url"])}
          />
        </ActionPanel>
      }
    />
  );
}

function pathOf(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}
