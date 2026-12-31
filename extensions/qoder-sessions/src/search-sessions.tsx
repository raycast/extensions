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
  showToast,
  Keyboard,
} from "@raycast/api";
import { useEffect, useMemo, useState } from "react";
import { join } from "node:path";
import { exec } from "./lib/util";
import {
  getTranscript,
  loadSessions,
  originKind,
  sourceLabel,
} from "./lib/search";
import type { SessionItem } from "./lib/types";
import { formatDateTime, formatRelative, truncate } from "./lib/util";

interface Preferences {
  qodercliPath: string;
  terminal: "Terminal" | "iTerm2" | "Warp" | "Ghostty";
  includeSubagents: boolean;
}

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

function appleScriptString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function resumeCommand(item: SessionItem, preferences: Preferences): string {
  const cli = preferences.qodercliPath?.trim() || "qodercli";
  const parts: string[] = [];
  if (item.projectPath) parts.push(`cd ${shellQuote(item.projectPath)}`);
  parts.push(`${shellQuote(cli)} --resume ${shellQuote(item.id)}`);
  return parts.join(" && ");
}

async function run(command: string, args: string[]): Promise<void> {
  await exec(command, args, { timeout: 12_000 });
}

async function runAppleScript(script: string): Promise<void> {
  await run("/usr/bin/osascript", ["-e", script]);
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

async function resume(
  item: SessionItem,
  preferences: Preferences,
): Promise<void> {
  const command = resumeCommand(item, preferences);
  const terminal = preferences.terminal;

  if (terminal === "Warp" || terminal === "Ghostty") {
    await Clipboard.copy(command);
    await showToast({
      style: Toast.Style.Success,
      title: `${terminal} Resume Command Copied`,
      message: `Direct command injection is not supported in ${terminal}. Paste the command in your terminal.`,
    });
    return;
  }

  try {
    if (terminal === "iTerm2") {
      await runAppleScript(
        `tell application "iTerm"
  activate
  create window with default profile command "${appleScriptString(command)}"
end tell`,
      );
    } else {
      await runAppleScript(
        `tell application "Terminal"
  activate
  do script "${appleScriptString(command)}"
end tell`,
      );
    }
    await showToast({
      style: Toast.Style.Success,
      title: "Resumed Session in Terminal",
    });
  } catch {
    await Clipboard.copy(command);
    await showToast({
      style: Toast.Style.Failure,
      title: "Failed to Open Terminal",
      message: "Resume command copied. Paste it manually in your terminal.",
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

function SessionActions({
  item,
  preferences,
  onRefresh,
}: {
  item: SessionItem;
  preferences: Preferences;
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
  const preferences = getPreferenceValues<Preferences>();
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<SessionItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [refreshKey, setRefreshKey] = useState(0);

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
            setItems(result);
            setError(undefined);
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
          detail={
            <List.Item.Detail
              markdown={detailMarkdown(item)}
              metadata={itemMetadata(item)}
            />
          }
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
