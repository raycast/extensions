import { useEffect, useRef, useState } from "react";
import { Action, ActionPanel, Clipboard, List, Toast, open, showInFinder, showToast, Keyboard } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { existsSync } from "node:fs";
import { basename } from "node:path";
import {
  copyCaptureText,
  copyScreenshot,
  createPersistentSearchSession,
  requireSnaplog,
  openSavedCapture,
  quickLookPath,
  revealCapture,
  runProcess,
} from "./snaplog.js";
import type { Capture, SearchReply, SearchSession } from "./snaplog.js";

const DATE_FORMATTER = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function dateLabel(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : DATE_FORMATTER.format(date);
}

function displayText(capture: Capture): string {
  const text = capture.excerpt?.trim() || capture.text.trim();
  return text ? text.replace(/\s+/g, " ") : "No recognized text.";
}

function annotation(capture: Capture): string | undefined {
  const full = [capture.note, capture.tags?.map((tag) => `#${tag}`).join(" ")].filter(Boolean).join(" · ");
  if (full.length <= 72) return full || undefined;
  return `${full.slice(0, 71).trimEnd()}…`;
}

async function runAction(title: string, action: () => Promise<unknown>, successTitle?: string): Promise<void> {
  try {
    const result = await action();
    if (result === false) {
      await showToast({
        style: Toast.Style.Failure,
        title: "No Text to Copy",
        message: "This screenshot has no recognized text.",
      });
    } else if (successTitle) {
      await showToast({ style: Toast.Style.Success, title: successTitle });
    }
  } catch (error) {
    await showFailureToast(error, { title });
  }
}

function invokeSnaplog(args: string[]): Promise<string> {
  return runProcess(requireSnaplog(), args).promise;
}

export default function SearchScreenshots() {
  const [query, setQuery] = useState("");
  const [lastReply, setLastReply] = useState<SearchReply | undefined>(undefined);
  const session = useRef<SearchSession | null>(null);

  useEffect(() => {
    const current = createPersistentSearchSession();
    session.current = current;
    return () => current.close();
  }, []);
  const { data, error, isLoading, revalidate } = usePromise(
    async (value: string) => ({ query: value, reply: await session.current?.search(value) }),
    [query],
    {
      onData: (result) => {
        if (result.reply) setLastReply(result.reply);
      },
      onError: () => {
        // The empty view shows the error and offers Retry.
      },
    },
  );

  const reply = data?.query === query ? data.reply : undefined;
  const loading = isLoading || (!reply && !error);
  const activeReply = reply ?? lastReply;
  const captures = activeReply?.captures ?? [];
  const totalMatches = activeReply?.totalMatches ?? 0;
  const limited = totalMatches > captures.length;
  const sectionTitle = limited ? `Showing ${captures.length} of ${totalMatches} screenshots` : undefined;

  return (
    <List
      searchBarPlaceholder="Search Snaplog"
      searchText={query}
      onSearchTextChange={setQuery}
      isLoading={loading}
      filtering={false}
    >
      {error && !loading ? (
        <List.EmptyView
          title="Couldn’t Search Screenshots"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" shortcut={Keyboard.Shortcut.Common.Refresh} onAction={() => void revalidate()} />
            </ActionPanel>
          }
        />
      ) : loading && !activeReply ? (
        <List.EmptyView title="Searching Screenshots" />
      ) : captures.length === 0 ? (
        <List.EmptyView
          title={query.trim() ? "No Matches" : "No Screenshots"}
          description={query.trim() ? "Try another search." : "Screenshots saved with Snaplog will appear here."}
        />
      ) : (
        <List.Section title={sectionTitle}>
          {captures.map((capture) => {
            const date = dateLabel(capture.capturedAt);
            const previewPath = quickLookPath(capture);
            const title = capture.windowTitle || basename(capture.htmlPath, ".html");
            const noteAndTags = annotation(capture);
            const accessories = [
              { text: [capture.app, date].filter(Boolean).join(" · ") },
              ...(noteAndTags ? [{ text: noteAndTags }] : []),
            ];

            return (
              <List.Item
                key={capture.htmlPath}
                title={title}
                subtitle={displayText(capture)}
                accessories={accessories}
                quickLook={previewPath ? { path: previewPath } : undefined}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      <Action
                        title="Open Screenshot"
                        onAction={() =>
                          void runAction("Could Not Open Screenshot", () => openSavedCapture(capture, existsSync, open))
                        }
                      />
                      <Action
                        title="Reveal in Finder"
                        onAction={() =>
                          void runAction("Could Not Reveal Screenshot", () =>
                            revealCapture(capture, existsSync, showInFinder),
                          )
                        }
                      />
                      {previewPath && <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />}
                    </ActionPanel.Section>
                    <ActionPanel.Section title="Copy">
                      <Action
                        title="Copy Screenshot"
                        shortcut={Keyboard.Shortcut.Common.Copy}
                        onAction={() =>
                          void runAction(
                            "Could Not Copy Screenshot",
                            () => copyScreenshot(capture.htmlPath, invokeSnaplog),
                            "Screenshot Copied",
                          )
                        }
                      />
                      <Action
                        title="Copy Text"
                        shortcut={Keyboard.Shortcut.Common.CopyName}
                        onAction={() =>
                          void runAction(
                            "Could Not Copy Text",
                            () => copyCaptureText(capture.htmlPath, invokeSnaplog, Clipboard.copy),
                            "Text Copied",
                          )
                        }
                      />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
