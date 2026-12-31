import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Detail,
  Icon,
  List,
  Toast,
  environment,
  getPreferenceValues,
  open,
  openExtensionPreferences,
  showToast,
  Keyboard,
} from "@raycast/api";
import { useEffect, useMemo, useRef, useState } from "react";
import { join } from "node:path";
import { stat } from "node:fs/promises";
import { runAppleScript } from "@raycast/utils";
import { exec } from "./lib/util";
import {
  getTranscript,
  loadSessions,
  originKind,
  sourceLabel,
} from "./lib/search";
import type { SessionItem } from "./lib/types";
import { formatDateTime, formatRelative, truncate } from "./lib/util";

const sourceIcon = (item: SessionItem) => {
  const kind = originKind(item);
  const file =
    kind === "qoderide"
      ? "qoderide.png"
      : kind === "qoder"
        ? "qoder.png"
        : "terminal.png";
  return join(environment.assetsPath, file);
};

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function resumeCommand(
  item: SessionItem,
  preferences: Preferences.SearchSessions,
): string {
  const cli = preferences.qodercliPath?.trim() || "qodercli";
  const parts: string[] = [];
  if (item.projectPath) parts.push(`cd ${shellQuote(item.projectPath)}`);
  parts.push(`${shellQuote(cli)} --resume ${shellQuote(item.id)}`);
  return parts.join(" && ");
}

async function run(command: string, args: string[]): Promise<void> {
  await exec(command, args, { timeout: 12_000 });
}

async function assertResumableEnvironment(
  item: SessionItem,
  preferences: Preferences.SearchSessions,
): Promise<string | undefined> {
  if (item.projectPath) {
    try {
      const info = await stat(item.projectPath);
      if (!info.isDirectory()) return `Not a directory: ${item.projectPath}`;
    } catch {
      return `Directory does not exist: ${item.projectPath}`;
    }
  }
  const cli = preferences.qodercliPath?.trim() || "qodercli";
  try {
    const out = await exec(
      "/bin/zsh",
      ["-lic", 'command -v "$1"', "check-cli", cli],
      { timeout: 10_000 },
    );
    if (!out.trim()) return `Command not found: ${cli}`;
  } catch {
    return `Command not found: ${cli}. Update the Qoder CLI preference or your PATH.`;
  }
  return undefined;
}

function localPathOf(value: string): string {
  const raw = value.trim();
  if (raw.startsWith("file://")) {
    try {
      return decodeURIComponent(new URL(raw).pathname);
    } catch {
      return "";
    }
  }
  return raw;
}

function isWorkspaceFilePath(p: string): boolean {
  return p.endsWith(".code-workspace") || p.endsWith("/workspace.json");
}

async function openInIde(item: SessionItem): Promise<void> {
  const target = localPathOf(item.projectPath);
  if (target.startsWith("/")) {
    await run("/usr/bin/open", ["-a", "Qoder IDE", target]);
    await Clipboard.copy(item.title);
    await showToast({
      style: Toast.Style.Success,
      title: isWorkspaceFilePath(target)
        ? "Restored Workspace in Qoder IDE"
        : "Opened Folder in Qoder IDE",
      message:
        "Session title copied. Paste it into IDE chat history to locate this session.",
    });
    return;
  }
  await run("/usr/bin/open", ["-a", "Qoder IDE"]);
  await showToast({
    style: Toast.Style.Success,
    title: "Opened Qoder IDE",
    message:
      "Original workspace path is unavailable. Switch workspaces in IDE history.",
  });
}

async function openInApp(item: SessionItem): Promise<void> {
  await run("/usr/bin/open", ["-a", "Qoder"]);
  await Clipboard.copy(item.title);
  await showToast({
    style: Toast.Style.Success,
    title: "Opened Qoder",
    message:
      "Session title copied. Paste it into the Qoder history list to find this session.",
  });
}

async function openFolder(item: SessionItem): Promise<void> {
  const target = localPathOf(item.projectPath);
  if (!target.startsWith("/") || isWorkspaceFilePath(target)) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No Folder to Open",
      message: "Use Open Workspace in Qoder IDE to restore this workspace.",
    });
    return;
  }
  await open(target);
}

async function copyTranscript(item: SessionItem): Promise<void> {
  try {
    const text = await getTranscript(item);
    if (!text) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Transcript Unavailable",
        message: "This session has no readable local transcript.",
      });
      return;
    }
    await Clipboard.copy(text);
    await showToast({ style: Toast.Style.Success, title: "Copied Transcript" });
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Failed to Read Transcript",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

const TERMINAL_APPLESCRIPT = `on run argv
  set shellCmd to item 1 of argv
  tell application "Terminal"
    activate
    do script shellCmd
  end tell
end run`;

const ITERM_APPLESCRIPT = `on run argv
  set shellCmd to item 1 of argv
  tell application "iTerm"
    activate
    set newWindow to (create window with default profile)
    tell current session of newWindow
      write text shellCmd
    end tell
  end tell
end run`;

async function resume(
  item: SessionItem,
  preferences: Preferences.SearchSessions,
): Promise<void> {
  const problem = await assertResumableEnvironment(item, preferences);
  if (problem) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Cannot Resume Session",
      message: problem,
    });
    return;
  }

  const command = resumeCommand(item, preferences);
  const terminal = preferences.terminal;

  if (terminal === "Warp" || terminal === "Ghostty") {
    try {
      await Clipboard.copy(command);
      await showToast({
        style: Toast.Style.Success,
        title: `${terminal} Resume Command Copied`,
        message: `Paste the command into ${terminal} to resume.`,
      });
    } catch {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to Copy Command",
      });
    }
    return;
  }

  try {
    if (terminal === "iTerm2") {
      await runAppleScript(ITERM_APPLESCRIPT, [command]);
    } else {
      await runAppleScript(TERMINAL_APPLESCRIPT, [command]);
    }
    await showToast({
      style: Toast.Style.Success,
      title: "Resume Command Sent to Terminal",
      message: `Sent to ${terminal}. Check its window to confirm the session started.`,
    });
  } catch {
    await Clipboard.copy(command);
    await showToast({
      style: Toast.Style.Failure,
      title: "Terminal Automation Failed",
      message:
        "Resume command copied. Allow Automation access for Raycast or paste it manually.",
    });
  }
}

function detailMarkdown(item: SessionItem): string {
  const lines: string[] = [];
  if (item.lastPrompt) {
    lines.push("Last prompt:", "", `> ${item.lastPrompt}`, "");
  }
  if (item.snippet) {
    lines.push(
      "Match excerpt:",
      "",
      `> ${item.snippet.replace(/\n/g, "\n> ")}`,
      "",
    );
  }
  lines.push("---", "");
  if (item.titleOnly) {
    lines.push(
      "> Qoder IDE stores chat message bodies encrypted on disk, so this extension indexes only titles, workspace paths, and timestamps.",
      "> The primary action opens the original workspace (`.code-workspace` or folder, including its worktrees) and copies the session title so you can find it in IDE chat history.",
      "",
    );
  } else {
    lines.push(
      "Use `View Transcript` to read the conversation, or `Resume in Terminal` to continue it.",
      "",
    );
  }
  return lines.join("\n");
}

function itemMetadata(item: SessionItem) {
  return (
    <List.Item.Detail.Metadata>
      <List.Item.Detail.Metadata.Label
        title="Source"
        text={sourceLabel(item)}
        icon={sourceIcon(item)}
      />
      <List.Item.Detail.Metadata.Label
        title={
          item.ide && isWorkspaceFilePath(localPathOf(item.projectPath))
            ? "Workspace File"
            : "Directory"
        }
        text={localPathOf(item.projectPath) || "Unknown"}
      />
      <List.Item.Detail.Metadata.Label
        title="Last Updated"
        text={formatDateTime(item.updatedAt)}
      />
      <List.Item.Detail.Metadata.Label title="Session ID" text={item.id} />
      {item.kind ? (
        <List.Item.Detail.Metadata.Label title="Type" text={item.kind} />
      ) : null}
      {item.titleOnly ? (
        <List.Item.Detail.Metadata.TagList title="Search Scope">
          <List.Item.Detail.Metadata.TagList.Item
            text="Title only"
            color={Color.Orange}
          />
        </List.Item.Detail.Metadata.TagList>
      ) : null}
    </List.Item.Detail.Metadata>
  );
}

function TranscriptDetail({ item }: { item: SessionItem }) {
  const [markdown, setMarkdown] = useState<string>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    getTranscript(item)
      .then((text) => {
        if (!cancelled) setMarkdown(text ?? undefined);
      })
      .catch((reason) => {
        if (!cancelled)
          setError(reason instanceof Error ? reason.message : String(reason));
      });
    return () => {
      cancelled = true;
    };
  }, [item.id]);

  return (
    <Detail
      isLoading={!markdown && !error}
      navigationTitle="Transcript"
      markdown={
        markdown ?? `# ${item.title}\n\n${error ?? "Loading transcript…"}`
      }
    />
  );
}

function SessionInfoDetail({ item }: { item: SessionItem }) {
  return (
    <Detail
      navigationTitle="Session Info"
      markdown={detailMarkdown(item)}
      metadata={itemMetadata(item)}
    />
  );
}

function SessionActions({
  item,
  preferences,
  onRefresh,
}: {
  item: SessionItem;
  preferences: Preferences.SearchSessions;
  onRefresh: () => void;
}) {
  const kind = originKind(item);
  const canShowTranscript =
    Boolean(item.transcriptPath) || Boolean(item.desktopId);

  return (
    <ActionPanel>
      <ActionPanel.Section>
        {kind === "qoderide" ? (
          <Action
            title="Open Workspace in Qoder IDE"
            icon={Icon.Code}
            onAction={() => openInIde(item)}
          />
        ) : kind === "qoder" ? (
          <Action
            title="Open in Qoder"
            icon={Icon.AppWindow}
            onAction={() => openInApp(item)}
          />
        ) : (
          <Action
            title="Resume in Terminal"
            icon={Icon.Terminal}
            onAction={() => resume(item, preferences)}
          />
        )}
        {item.resumable && kind !== "qodercli" ? (
          <Action
            title="Resume with Qodercli in Terminal"
            icon={Icon.Terminal}
            onAction={() => resume(item, preferences)}
          />
        ) : null}
        {item.resumable ? (
          <Action.CopyToClipboard
            title="Copy Resume Command"
            content={resumeCommand(item, preferences)}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        ) : null}
        <Action.CopyToClipboard title="Copy Session ID" content={item.id} />
        {kind === "qoderide" ? (
          <Action.CopyToClipboard
            title="Copy Session Title"
            content={item.title}
          />
        ) : null}
      </ActionPanel.Section>

      {canShowTranscript ? (
        <ActionPanel.Section>
          <Action.Push
            title="View Transcript"
            icon={Icon.Eye}
            shortcut={{ modifiers: ["cmd"], key: "t" }}
            target={<TranscriptDetail item={item} />}
          />
          <Action
            title="Copy Transcript"
            icon={Icon.Clipboard}
            onAction={() => copyTranscript(item)}
          />
        </ActionPanel.Section>
      ) : null}

      <ActionPanel.Section>
        <Action.Push
          title="View Session Info"
          icon={Icon.Info}
          target={<SessionInfoDetail item={item} />}
        />
        {!isWorkspaceFilePath(localPathOf(item.projectPath)) ? (
          <Action
            title="Open Project Folder"
            icon={Icon.Folder}
            onAction={() => openFolder(item)}
          />
        ) : null}
        {kind !== "qoderide" ? (
          <Action
            title="Open in Qoder IDE"
            icon={Icon.Code}
            onAction={() => openInIde(item)}
          />
        ) : null}
        {kind !== "qoder" ? (
          <Action
            title="Open in Qoder"
            icon={Icon.AppWindow}
            onAction={() => openInApp(item)}
          />
        ) : null}
      </ActionPanel.Section>

      <ActionPanel.Section>
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={onRefresh}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

export default function SearchQoderSessions() {
  const preferences = getPreferenceValues<Preferences.SearchSessions>();
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<SessionItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [refreshKey, setRefreshKey] = useState(0);
  const lastWarnedError = useRef<string>("");

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(
      async () => {
        setIsLoading(true);
        try {
          const result = await loadSessions(query, {
            includeSubagents: preferences.includeSubagents,
          });
          if (!cancelled) {
            setItems(result.items);
            const errorsText = result.errors.join("\n");
            setError(
              result.items.length === 0 && errorsText ? errorsText : undefined,
            );
            if (errorsText && errorsText !== lastWarnedError.current) {
              lastWarnedError.current = errorsText;
              await showToast({
                style: Toast.Style.Failure,
                title: "Some Session Sources Failed to Load",
                message: result.errors[0],
              });
            } else if (!errorsText) {
              lastWarnedError.current = "";
            }
          }
        } catch (reason) {
          if (!cancelled)
            setError(reason instanceof Error ? reason.message : String(reason));
        } finally {
          if (!cancelled) setIsLoading(false);
        }
      },
      query ? 320 : 0,
    );

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, refreshKey]);

  const emptyDescription = useMemo(() => {
    if (error) return error;
    if (query)
      return "Try another keyword. You can also type qoder, qoderide, or qodercli to filter by source.";
    return "Search local Qoder CLI, Qoder App, and Qoder IDE sessions.";
  }, [error, query]);

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      searchText={query}
      searchBarPlaceholder="Search Qoder sessions or type qoderide / qodercli…"
      onSearchTextChange={setQuery}
    >
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title={
          error
            ? "Failed to Load Sessions"
            : isLoading
              ? "Scanning Sessions…"
              : "No Sessions Found"
        }
        description={emptyDescription}
        actions={
          error ? (
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={() => setRefreshKey((value) => value + 1)}
              />
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={() => openExtensionPreferences()}
              />
            </ActionPanel>
          ) : undefined
        }
      />
      {items.map((item) => (
        <List.Item
          key={`${item.ide ? "ide" : "local"}:${item.id}`}
          icon={sourceIcon(item)}
          title={{ value: item.title, tooltip: item.title }}
          subtitle={{
            value: item.lastPrompt
              ? truncate(item.lastPrompt, 30)
              : item.projectName,
            tooltip: item.lastPrompt
              ? `${item.lastPrompt}\n${item.projectPath}`
              : item.projectPath,
          }}
          keywords={[
            item.id,
            item.projectName,
            originKind(item),
            sourceLabel(item),
          ]}
          accessories={[{ text: formatRelative(item.updatedAt) }]}
          actions={
            <SessionActions
              item={item}
              preferences={preferences}
              onRefresh={() => setRefreshKey((value) => value + 1)}
            />
          }
        />
      ))}
    </List>
  );
}
