import { Action, Icon, List, environment } from "@raycast/api";
import { useEffect, useState } from "react";

import { elapsed, formatDuration, progressText, statusColor, statusIcon, statusLabel } from "./lib/present";
import { listRenders, projectName } from "./lib/runner";
import { RenderActions } from "./render-actions";
import { RenderView } from "./render-view";

const when = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default function ManageRenders() {
  const [renders, setRenders] = useState(() => listRenders(environment.supportPath));
  const refresh = () => setRenders(listRenders(environment.supportPath));
  const anyRunning = renders.some((r) => r.status === "running");

  // Only polls while something is rendering.
  useEffect(() => {
    if (!anyRunning) return;
    const timer = setInterval(refresh, 2000);
    return () => clearInterval(timer);
  }, [anyRunning]);

  const running = renders.filter((r) => r.status === "running");
  const finished = renders.filter((r) => r.status !== "running");

  const item = (render: (typeof renders)[number]) => (
    <List.Item
      key={render.id}
      icon={statusIcon(render.status)}
      title={projectName(render)}
      subtitle={progressText(render)}
      keywords={[render.appName, render.projectPath, render.comp ?? ""]}
      accessories={[
        { text: formatDuration(elapsed(render)), icon: Icon.Clock },
        { text: when(render.startedAt) },
        { tag: { value: statusLabel[render.status], color: statusColor[render.status] } },
      ]}
      actions={
        <RenderActions
          render={render}
          onChange={refresh}
          primary={<Action.Push title="Show Progress" icon={Icon.Eye} target={<RenderView id={render.id} />} />}
        />
      }
    />
  );

  return (
    <List searchBarPlaceholder="Search renders">
      <List.EmptyView
        icon={Icon.Video}
        title="No renders yet"
        description="Start one with Render Comp. It shows up here while it runs and after it's done."
      />
      {running.length > 0 && <List.Section title="Rendering">{running.map(item)}</List.Section>}
      {finished.length > 0 && <List.Section title="Finished">{finished.map(item)}</List.Section>}
    </List>
  );
}
