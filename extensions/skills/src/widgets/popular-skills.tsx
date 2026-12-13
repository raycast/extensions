import { Image, Action, ActionPanel, Color, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { parsePopularSkills, type PopularSkill } from "../utils/popular-skills";

async function fetchPopularSkills(): Promise<PopularSkill[]> {
  const response = await fetch("https://skills.sh", { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`skills.sh returned ${response.status}`);
  return parsePopularSkills(await response.text());
}

function formatInstalls(installs: number): string {
  if (installs >= 1_000_000) return `${(installs / 1_000_000).toFixed(1)}M`;
  if (installs >= 1_000) return `${(installs / 1_000).toFixed(1)}K`;
  return installs.toLocaleString();
}

export default function PopularSkillsWidget() {
  const {
    data: cachedData,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(fetchPopularSkills, [], { onError: () => {} });
  const data = error ? undefined : cachedData;
  useEffect(() => {
    const timer = setInterval(() => void revalidate(), 15 * 60_000);
    return () => clearInterval(timer);
  }, [revalidate]);

  return (
    <Widget.List
      layout="tiles"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Browse Skills on skills.sh" url="https://skills.sh" />
          <Action
            title="Search Skills"
            icon={Icon.MagnifyingGlass}
            onAction={() => launchCommand({ name: "search-skills", type: LaunchType.UserInitiated })}
          />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Couldn't load popular skills" : "No popular skills found"}
        subtitle={error?.message ?? "Check the skills.sh leaderboard"}
      />
      {data?.map((skill, index) => (
        <Widget.List.Item
          key={skill.id}
          id={`popular-${skill.id}`}
          title={skill.name}
          subtitle={skill.source.split("/")[0]}
          icon={{
            value: {
              source: `https://github.com/${encodeURIComponent(skill.source.split("/")[0])}.png?size=64`,
              mask: Image.Mask.Circle,
              fallback: "icon.png",
            },
            tooltip: `#${index + 1} · ${skill.name}\n${skill.source}`,
          }}
          accessories={[
            {
              text: { value: formatInstalls(skill.installs), color: index < 3 ? Color.Orange : Color.SecondaryText },
              icon: Icon.Download,
              tooltip: `${skill.installs.toLocaleString()} installs · Rank #${index + 1}`,
            },
          ]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Skill on skills.sh" url={skill.url} />
              <Action
                title="Search Skills"
                icon={Icon.MagnifyingGlass}
                onAction={() => launchCommand({ name: "search-skills", type: LaunchType.UserInitiated })}
              />
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
