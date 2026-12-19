import { Action, ActionPanel, Color, Detail, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getStudyMarkdown, listStudies, Study } from "./lib/frank";

function StudyDetail({ study }: { study: Study }) {
  const { data, isLoading } = usePromise(getStudyMarkdown, [study.id], {
    failureToastOptions: { title: "Could not load the study" },
  });
  return (
    <Detail
      navigationTitle={study.name}
      isLoading={isLoading}
      markdown={data ?? ""}
      actions={
        <ActionPanel>
          {study.link ? <Action.OpenInBrowser title="Open Interview Link" url={study.link} /> : null}
          <Action.CopyToClipboard title="Copy Study ID" content={study.id} />
        </ActionPanel>
      }
    />
  );
}

function statusColor(status?: string): Color {
  const s = (status ?? "").toLowerCase();
  if (s.includes("live") || s.includes("publish") || s.includes("active")) return Color.Green;
  if (s.includes("draft")) return Color.SecondaryText;
  return Color.Orange;
}

export default function Command() {
  const { data, error, isLoading, revalidate } = usePromise(listStudies, [], {
    failureToastOptions: { title: "Could not load your Frank studies" },
  });

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search your studies">
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could not load your Frank studies"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Microphone}
          title="No studies yet"
          description="Use Start Customer Study to draft your first voice interview study."
        />
      )}
      {(data ?? []).map((study) => (
        <List.Item
          key={study.id}
          title={study.name}
          subtitle={study.type}
          accessories={study.status ? [{ tag: { value: study.status, color: statusColor(study.status) } }] : []}
          actions={
            <ActionPanel>
              <Action.Push title="Show Study" icon={Icon.Eye} target={<StudyDetail study={study} />} />
              {study.link ? (
                <>
                  <Action.OpenInBrowser title="Open Interview Link" url={study.link} />
                  <Action.CopyToClipboard title="Copy Interview Link" content={study.link} />
                </>
              ) : null}
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
