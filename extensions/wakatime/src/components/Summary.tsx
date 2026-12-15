import { useMemo } from "react";
import { compareDesc, formatDistance } from "date-fns";
import { Action, ActionPanel, Icon, List } from "@raycast/api";

import { useProjects, useSummary } from "../hooks";
import { getDuration } from "../utils";
import { compareActivity, breakdown, type InsightRange } from "../utils/insights";
import { InsightViews } from "./InsightViews";

export const RangeStatsList: React.FC<ShowDetailProps & { isPro: boolean }> = (props) => {
  const { data: summary } = useSummary(props.isPro);

  if (!summary) return null;
  const today = summary.find(([range]) => range === "Today")?.[1];
  const yesterday = summary.find(([range]) => range === "Yesterday")?.[1];

  return (
    <>
      {today?.ok && yesterday?.ok && <ActivityChange today={today.result} yesterday={yesterday.result} {...props} />}
      <List.Section title="Stats Summary">
        {summary.map(([key, response]) =>
          response.ok ? (
            <RangeStatsItem key={key} title={key} range={response.result} {...props} />
          ) : (
            <List.Item key={key} title={key} icon={Icon.Warning} subtitle={response.error} />
          ),
        )}
      </List.Section>
    </>
  );
};

const keys = ["categories", "editors", "languages", "projects"] as const;

const RangeStatsItem: React.FC<SummaryItemProps> = ({ range, setShowDetail, showDetail, title }) => {
  const md = useMemo(
    () =>
      [
        `## ${title}`,
        getDuration(range.cumulative_total.seconds),
        "---",
        ...keys.flatMap((key) => [
          `### ${key[0].toUpperCase()}${key.slice(1)}`,
          ...breakdown(range, key)
            .slice(0, 5)
            .map(({ name, seconds }) => `- ${name} (**${getDuration(seconds)}**)`),
        ]),
      ].join("\n\n"),
    [range, title],
  );

  const props = useMemo<Partial<List.Item.Props>>(() => {
    if (showDetail) return { detail: <List.Item.Detail markdown={md} /> };
    return { accessories: [{ tooltip: "Cumulative Total", text: getDuration(range.cumulative_total.seconds) }] };
  }, [md, range.cumulative_total.seconds, showDetail]);

  return (
    <List.Item
      {...props}
      title={title}
      actions={
        <ActionPanel>
          <Action
            icon={Icon.Sidebar}
            onAction={() => setShowDetail(!showDetail)}
            title={showDetail ? "Hide Details" : "Show Details"}
          />
          <Action.Push
            title="Show Coding Insights"
            icon={Icon.BarChart}
            target={<InsightViews summary={range} range={title} />}
          />
        </ActionPanel>
      }
    />
  );
};

export const ProjectsStatsList: React.FC = () => {
  const { data: { data: projects } = {}, isLoading } = useProjects();

  if (isLoading) return null;

  return (
    <List.Section title="Projects">
      {projects
        ?.sort((a, b) => compareDesc(new Date(a.last_heartbeat_at), new Date(b.last_heartbeat_at)))
        .slice(0, 5)
        .map((project) => (
          <List.Item
            key={project.id}
            title={project.name}
            actions={
              <ActionPanel>
                {project.has_public_url && (
                  <Action.OpenInBrowser title="Open in Browser" url={`https://wakatime.com${project.url}`} />
                )}
              </ActionPanel>
            }
            accessories={[
              {
                tooltip: "Last heartbeat",
                text: formatDistance(new Date(project.last_heartbeat_at), new Date(), { addSuffix: true }),
              },
            ]}
          />
        ))}
    </List.Section>
  );
};

function ActivityChange({
  today,
  yesterday,
  showDetail,
  setShowDetail,
}: ShowDetailProps & {
  today: WakaTime.Summary;
  yesterday: WakaTime.Summary;
}) {
  const { seconds, percent, languages } = compareActivity(today, yesterday);
  const direction = seconds > 0 ? "more" : "less";
  const title =
    seconds === 0
      ? Math.floor(today.cumulative_total.seconds) > 0
        ? "Same coding time as yesterday"
        : "No activity today or yesterday"
      : `${getDuration(Math.abs(seconds))} ${direction} than yesterday`;
  const markdown = [
    `## ${title}`,
    `Today: **${getDuration(today.cumulative_total.seconds)}** · Yesterday: **${getDuration(yesterday.cumulative_total.seconds)}**`,
    ...(languages.length
      ? [
          "### Language changes",
          ...languages.map(
            ({ name, seconds }) =>
              `- ${name.replace(/[\\*_[\]`<>~]/g, "\\$&").replace(/[\r\n]/g, " ")} · ${getDuration(Math.abs(seconds))} ${seconds > 0 ? "more" : "less"}`,
          ),
        ]
      : []),
  ].join("\n\n");

  return (
    <List.Item
      detail={showDetail ? <List.Item.Detail markdown={markdown} /> : undefined}
      title={title}
      accessories={
        showDetail || percent === undefined
          ? undefined
          : [{ text: `${percent > 0 ? "+" : ""}${percent}%`, icon: Icon.Heartbeat }]
      }
      actions={
        <ActionPanel>
          <Action
            icon={Icon.Sidebar}
            onAction={() => setShowDetail(!showDetail)}
            title={showDetail ? "Hide Details" : "Show Details"}
          />
        </ActionPanel>
      }
    />
  );
}

interface SummaryItemProps extends ShowDetailProps {
  title: InsightRange;
  range: WakaTime.Summary;
  showDetail: boolean;
  setShowDetail: React.Dispatch<React.SetStateAction<boolean>>;
}

interface ShowDetailProps {
  showDetail: boolean;
  setShowDetail: React.Dispatch<React.SetStateAction<boolean>>;
}
