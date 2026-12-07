import { Action, ActionPanel, getPreferenceValues, Icon, List, open, showToast, Toast } from "@raycast/api";
import { useExec } from "@raycast/utils";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { useState } from "react";

// Raycast does not inherit the shell PATH, so the binary is configured by absolute path.
const { msgvaultPath } = getPreferenceValues<Preferences>();

type SearchResult = {
  id: number;
  subject: string;
  from_name: string;
  from_email: string;
  sent_at: string;
  labels: string[];
  snippet: string;
  has_attachments: boolean;
  web_url: string;
};

// Chat messages export as JSON, not RFC 822, so they can't be opened as .eml.
function isChat(result: SearchResult) {
  return result.labels.some((label) => label === "iMessage" || label === "SMS");
}

async function openAsEml(result: SearchResult) {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Exporting message" });
  try {
    const file = join(tmpdir(), `msgvault-${result.id}.eml`);
    await promisify(execFile)(msgvaultPath, ["export-eml", String(result.id), "-o", file]);
    await open(file);
    await toast.hide();
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Export failed";
    toast.message = error instanceof Error ? error.message : String(error);
  }
}

export default function Command() {
  const [query, setQuery] = useState("");
  const { isLoading, data } = useExec(msgvaultPath, ["search", query, "--json"], {
    execute: query.trim().length > 0,
    keepPreviousData: true,
    parseOutput: ({ stdout }) => JSON.parse(stdout) as SearchResult[],
  });

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="from:amazon has:attachment newer_than:30d"
      throttle
    >
      {(query.trim() ? (data ?? []) : []).map((result) => (
        <List.Item
          key={result.id}
          icon={isChat(result) ? Icon.Message : Icon.Envelope}
          title={result.subject || result.snippet || "(no subject)"}
          subtitle={result.from_name || result.from_email}
          accessories={[
            ...(result.has_attachments ? [{ icon: Icon.Paperclip }] : []),
            { date: new Date(result.sent_at) },
          ]}
          actions={
            <ActionPanel>
              {isChat(result) ? (
                <Action.OpenInBrowser title="Open in Msgvault" url={result.web_url} />
              ) : (
                <Action title="Open in Mail" icon={Icon.Envelope} onAction={() => openAsEml(result)} />
              )}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
