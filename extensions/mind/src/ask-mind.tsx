import { Action, ActionPanel, Detail, Icon, Keyboard, LaunchProps, List, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { askMind, baseUrl, MindApiError, QueryResponse } from "./api";

function toMarkdown(question: string, result: QueryResponse): string {
  const parts = [`# ${question}`, "", result.response?.trim() || "_MIND returned an empty answer._"];
  const sources = (result.sources ?? []).filter(Boolean);
  if (sources.length) {
    parts.push("", "---", "", "### Sources", "", ...sources.map((s) => `- ${s}`));
  }
  return parts.join("\n");
}

function Answer({ question, navigationTitle }: { question: string; navigationTitle?: string }) {
  const { data, isLoading, error, revalidate } = usePromise(askMind, [question], {
    failureToastOptions: { title: "MIND could not answer" },
  });

  const markdown = error
    ? `# ${question}\n\n**MIND could not answer.**\n\n${error.message}`
    : data
      ? toMarkdown(question, data)
      : `# ${question}\n\nAsking MIND...`;

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={navigationTitle}
      markdown={markdown}
      metadata={
        data ? (
          <Detail.Metadata>
            {data.model_used ? <Detail.Metadata.Label title="Model" text={data.model_used} /> : null}
            {typeof data.credits_used === "number" ? (
              <Detail.Metadata.Label title="Credits Used" text={String(data.credits_used)} />
            ) : null}
            <Detail.Metadata.Label title="Sources" text={String((data.sources ?? []).length)} />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          {data ? <Action.CopyToClipboard title="Copy Answer" content={data.response} /> : null}
          {data ? (
            <Action.Paste
              title="Paste Answer"
              content={data.response}
              shortcut={{
                macOS: { modifiers: ["cmd", "shift"], key: "v" },
                Windows: { modifiers: ["ctrl", "shift"], key: "v" },
              }}
            />
          ) : null}
          <Action
            title="Ask Again"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={revalidate}
          />
          <Action.OpenInBrowser title="Open MIND" url={baseUrl()} />
          {error instanceof MindApiError && (error.status === 401 || error.status === 403) ? (
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          ) : null}
        </ActionPanel>
      }
    />
  );
}

export default function Command(props: LaunchProps<{ arguments: Arguments.AskMind }>) {
  const initial = props.arguments.question?.trim() || props.fallbackText?.trim() || "";
  const [question, setQuestion] = useState(initial);

  if (initial) {
    return <Answer question={initial} />;
  }

  return (
    <List searchBarPlaceholder="Ask MIND anything..." searchText={question} onSearchTextChange={setQuestion}>
      <List.EmptyView
        icon={{ source: "extension-icon.png" }}
        title={question.trim() ? `Ask "${question.trim()}"` : "Ask your MIND"}
        description={
          question.trim()
            ? "Press Enter to get an answer from your knowledge graph"
            : "Type a question, then press Enter"
        }
        actions={
          question.trim() ? (
            <ActionPanel>
              <Action.Push
                title="Ask MIND"
                icon={Icon.Stars}
                target={<Answer question={question.trim()} navigationTitle="Ask MIND" />}
              />
            </ActionPanel>
          ) : undefined
        }
      />
    </List>
  );
}
