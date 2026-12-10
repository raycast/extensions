import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  Widget,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { agentHarnesses } from "../agents.ts";
import { editorTitles } from "../editors.ts";
import { lastVisit } from "../launch.ts";
import { readResumeCard } from "../widget-streams.ts";
import { MissingCliError } from "../workstream.ts";
import type { Settings } from "../workstream.ts";
import { openWidgetCommand } from "./shared.ts";

const listCue = "Open List Workstreams";
const cardMessages = {
  unsupported: ["Workstream CLI update required", listCue],
  empty: ["No workstreams", listCue],
  "no-history": ["No recent workstream", listCue],
  removed: ["Last workstream unavailable", listCue],
} as const;

export default function ResumeWorkstreamCard() {
  const { data, error, isLoading, revalidate } = usePromise(
    async () => {
      const settings = getPreferenceValues<Settings>();
      return readResumeCard(settings, lastVisit(settings));
    },
    [],
    { onError: () => {} },
  );

  const current = isLoading || error ? undefined : data;
  const visit = current?.status === "ready" ? current.visit : undefined;
  let title = "Resume Workstream";
  let subtitle = "Checking workstreams";
  if (visit) {
    const { launcher } = visit;
    const app =
      "editor" in launcher
        ? editorTitles[launcher.editor]
        : agentHarnesses.find(({ id }) => id === launcher.agent)?.title;
    title = visit.name;
    subtitle = app ? `Resume in ${app}` : "Resume last workstream";
  } else if (current && current.status !== "ready") {
    [title, subtitle] = cardMessages[current.status];
  } else if (error instanceof MissingCliError) {
    title = "Install the Workstream CLI";
    subtitle = listCue;
  } else if (error) {
    title = "Couldn’t read workstreams";
    subtitle = "Check the CLI and configuration";
  }

  return (
    <Widget.Status
      title={title}
      subtitle={subtitle}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {visit && (
            <Action
              title="Resume Last Workstream"
              icon={Icon.Play}
              onAction={() => openWidgetCommand("resume-workstream")}
            />
          )}
          <Action
            title="List Workstreams"
            icon={Icon.List}
            onAction={() => openWidgetCommand("list-workstreams")}
          />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={revalidate}
          />
        </ActionPanel>
      }
    />
  );
}
