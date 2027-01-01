import { Action, ActionPanel, Color, Detail, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getStudyMarkdown, listStudies, Study } from "./lib/frank";

function plainMarkdown(text: string): string {
  return Array.from(text, (char) => ("\\`*_{}[]()<>#+.!|~-".includes(char) ? "\\" + char : char)).join("");
}

function StudyDetail({ study }: { study: Study }) {
  const { data, error, isLoading, revalidate } = usePromise(getStudyMarkdown, [study.id], {
    failureToastOptions: { title: "Could not load the study" },
  });
  const missing = !isLoading && !error && !data?.trim();
  const failed = Boolean(error) || missing;
  let markdown: string;
  if (error) {
    markdown =
      "# Could not load the study\n\n" +
      plainMarkdown(error.message || "Frank AI Researcher could not load this study.") +
      "\n\nChoose **Try Again** to reload this study.";
  } else if (missing) {
    markdown =
      "# Could not load the study\n\nFrank AI Researcher returned no study details. Choose **Try Again** to reload this study.";
  } else {
    markdown = isLoading && !data ? "Loading study from Frank AI Researcher..." : (data ?? "");
  }
  return (
    <Detail
      navigationTitle={study.name}
      isLoading={isLoading}
      markdown={markdown}
      actions={
        <ActionPanel>
          {failed ? <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} /> : null}
          {study.link ? <Action.OpenInBrowser title="Open Interview Link" url={study.link} icon={Icon.Globe} /> : null}
          <Action.CopyToClipboard title="Copy Study ID" content={study.id} icon={Icon.Clipboard} />
          {!failed ? (
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={revalidate}
            />
          ) : null}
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
          title="Could not load your Frank AI Researcher studies"
          description={error.message || "Frank AI Researcher could not load your studies. Try again."}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action.OpenInBrowser title="Open Frank AI Researcher" url="https://app.hifrank.ai" icon={Icon.Globe} />
            </ActionPanel>
          }
        />
      ) : !isLoading || data !== undefined ? (
        <List.EmptyView
          icon={Icon.Microphone}
          title="No studies yet"
          description="Use Start Customer Study to draft your first voice interview study."
        />
      ) : null}
      {(error ? [] : (data ?? [])).map((study) => (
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
                  <Action.OpenInBrowser title="Open Interview Link" url={study.link} icon={Icon.Globe} />
                  <Action.CopyToClipboard title="Copy Interview Link" content={study.link} icon={Icon.Clipboard} />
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
