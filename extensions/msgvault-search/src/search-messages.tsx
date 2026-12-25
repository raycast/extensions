import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  List,
  open,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { useExec } from "@raycast/utils";
import { execFile } from "node:child_process";
import { mkdir, readdir, rm, stat } from "node:fs/promises";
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

const exportDir = join(tmpdir(), "msgvault-search");
const EXPORT_TTL_MS = 60 * 60 * 1000;

// Exports hold full message bodies and attachments, so drop old ones before writing a new one.
async function pruneExports() {
  const now = Date.now();
  for (const name of await readdir(exportDir)) {
    const file = join(exportDir, name);
    try {
      if (now - (await stat(file)).mtimeMs > EXPORT_TTL_MS) await rm(file, { force: true });
    } catch {
      // Already gone or unreadable; the next run retries.
    }
  }
}

async function openAsEml(result: SearchResult) {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Exporting message" });
  const file = join(exportDir, `msgvault-${result.id}.eml`);
  try {
    await mkdir(exportDir, { recursive: true });
    await pruneExports();
    await promisify(execFile)(msgvaultPath, ["export-eml", String(result.id), "-o", file]);
    await open(file, "com.apple.mail");
    await toast.hide();
  } catch (error) {
    await rm(file, { force: true }).catch(() => {});
    toast.style = Toast.Style.Failure;
    toast.title = "Export failed";
    toast.message = error instanceof Error ? error.message : String(error);
  }
}

export default function Command() {
  const [query, setQuery] = useState("");
  const { isLoading, data, error, revalidate } = useExec(msgvaultPath, ["search", query, "--json"], {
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
      {error && query.trim() ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Search failed"
          description={
            "code" in error && error.code === "ENOENT"
              ? `msgvault was not found at ${msgvaultPath}. Install it (brew install msgvault) or set its location in the extension preferences.`
              : error.message
          }
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : null}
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
