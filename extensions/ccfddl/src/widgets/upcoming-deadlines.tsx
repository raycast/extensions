import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { loadDeadlines } from "../followed";
import { deadlineStyle } from "../utils";

const compactTime = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export default function UpcomingDeadlines() {
  const [manual, setManual] = useState(false);
  const { data, isLoading, error, revalidate } = usePromise(loadDeadlines, [manual]);
  const unavailable = data?.unavailable ?? [];
  const failed = error || unavailable.length > 0;
  const deadlines = error ? [] : data?.deadlines;
  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="Search CCF Conferences"
            icon={Icon.MagnifyingGlass}
            onAction={() => launchCommand({ name: "search", type: LaunchType.UserInitiated })}
          />
          <Action
            title="Reload Deadlines"
            icon={Icon.RotateClockwise}
            onAction={() => (manual ? revalidate() : setManual(true))}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={
          failed ? "Couldn’t load deadlines" : data?.following ? "No upcoming deadlines" : "No conferences followed"
        }
        subtitle={failed ? "Check your connection and reload." : "Follow a conference in Search CCF Conferences."}
      />
      {deadlines?.map((deadline, index) => {
        const { id, title, year, link, stage, time, stale } = deadline;
        const { color, time: timestamp } = deadlineStyle(deadline);
        const missing = index === 0 && unavailable.length ? `Couldn’t load ${unavailable.join(", ")}.` : "";
        const warning = [stale && "Stale data. The last refresh failed.", missing].filter(Boolean).join(" ");
        const tooltip = [`${title} ${year} · ${stage} deadline`, timestamp, warning].filter(Boolean).join("\n");
        return (
          <Widget.List.Item
            key={id}
            id={id}
            title={title}
            icon={{ value: stage === "Abstract" ? "abstract.svg" : "paper.svg", tooltip }}
            accessories={[
              {
                text: { value: compactTime.format(time).replace(",", ""), color },
                icon: warning ? { source: Icon.Warning, tintColor: Color.Orange } : undefined,
                tooltip,
              },
            ]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open Conference Website" url={link} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
