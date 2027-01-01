import { Action, ActionPanel, Detail, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useMemo, useState } from "react";

import { fetchRegistry } from "./api";
import { SkillListItem } from "./components/SkillListItem";
import { useOwnerFilter } from "./hooks/useOwnerFilter";
import { buildGithubIssueUrl, searchSkills } from "./skills";
import registrySnapshot from "./registry.json";

export default function Command() {
  const [searchText, setSearchText] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const { data, isLoading, error, revalidate } = useCachedPromise(fetchRegistry, [], {
    keepPreviousData: true,
  });

  const allSkills = data ?? registrySnapshot;
  const { owner, setOwner, ownerCounts, skills: ownerSkills } = useOwnerFilter(allSkills);
  const results = useMemo(() => searchSkills(ownerSkills, searchText), [ownerSkills, searchText]);

  const query = searchText.trim();
  const activeId = results.some((skill) => skill.slug === selectedId) ? selectedId : results[0]?.slug;
  const hasRegistry = allSkills.length > 0;

  if (error && !data && !hasRegistry) {
    return (
      <Detail
        markdown={`# Unable to Load UI Skills\n\n**Error:** ${error.message}\n\n---\n\nThe UI Skills registry request failed, so the skills list could not be shown.\n\nRetry the request. If the problem persists, report it on GitHub.`}
        actions={
          <ActionPanel>
            <Action title="Retry" icon={Icon.RotateClockwise} onAction={revalidate} />
            <Action.OpenInBrowser title="Open UI Skills" url="https://www.ui-skills.com/skills" icon={Icon.Globe} />
            <Action.OpenInBrowser
              title="Report Issue on GitHub"
              url={buildGithubIssueUrl({
                title: "Registry Error",
                description: "Failed to fetch the UI Skills registry (https://www.ui-skills.com/skills/registry.txt).",
                error,
                reproductionSteps: [
                  "Open Raycast and run the 'Search UI Skills' command.",
                  "Observe the resulting error.",
                ],
              })}
              icon={Icon.Bug}
            />
          </ActionPanel>
        }
      />
    );
  }

  const sectionTitle = query ? `Results for "${query}"` : owner === "all" ? "All UI Skills" : `UI Skills by ${owner}`;
  const summary = `${results.length} ${results.length === 1 ? "skill" : "skills"}`;
  const placeholder = hasRegistry
    ? `Search ${allSkills.length.toLocaleString("en-US")} UI skills…`
    : "Search UI skills…";

  return (
    <List
      isLoading={isLoading && !hasRegistry}
      filtering={false}
      searchBarPlaceholder={placeholder}
      onSearchTextChange={setSearchText}
      onSelectionChange={setSelectedId}
      searchBarAccessory={
        <List.Dropdown tooltip="Filter by Owner" value={owner} storeValue onChange={setOwner}>
          <List.Dropdown.Item title="All Owners" value="all" />
          <List.Dropdown.Section title="Owners">
            {[...ownerCounts.entries()].map(([ownerName, count]) => (
              <List.Dropdown.Item key={ownerName} title={`${ownerName} (${count})`} value={ownerName} />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {results.length === 0 && (!isLoading || hasRegistry) ? (
        <List.EmptyView
          title="No Skills Found"
          description={
            query
              ? `No UI skills match "${query}"${owner !== "all" ? ` by ${owner}` : ""}. Try a broader keyword or another owner.`
              : "No skills found for this owner."
          }
          icon={Icon.MagnifyingGlass}
          actions={
            <ActionPanel>
              {owner !== "all" ? (
                <Action title="Show All Owners" icon={Icon.Person} onAction={() => setOwner("all")} />
              ) : null}
              <Action title="Refresh Registry" icon={Icon.RotateClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section title={sectionTitle} subtitle={summary}>
          {results.map((skill) => (
            <SkillListItem key={skill.slug} skill={skill} active={skill.slug === activeId} />
          ))}
        </List.Section>
      )}
    </List>
  );
}
