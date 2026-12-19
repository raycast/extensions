import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Icon,
  Keyboard,
  List,
  open,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import * as fs from "node:fs";
import * as path from "node:path";
import { useCallback, useEffect, useRef, useState } from "react";
import { NotRunningView } from "./components/NotRunningView";
import {
  describeJobKind,
  describeJobTitle,
  extractJobOutputFiles,
  findInstalledPhospheneApp,
  listStudioJobs,
  PHOSPHENE_BENCHMARKS_URL,
  PHOSPHENE_DOCS_URL,
  PHOSPHENE_DOWNLOAD_URL,
  PhospheneJobRow,
  PhospheneJobsSnapshot,
  PhospheneNotRunningError,
  stopStudioJob,
} from "./lib/phosphene";

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]);

function statusAccessory(row: PhospheneJobRow): List.Item.Accessory[] {
  const status = (row.status || "queued").toLowerCase();
  if (status === "running") {
    const pct = row.progress?.pct !== undefined ? `${Math.round(row.progress.pct)}%` : "Running";
    const phase = row.progress?.phase_label ? `${row.progress.phase_label} · ${pct}` : pct;
    return [{ tag: { value: phase, color: Color.Blue } }];
  }
  if (status === "queued") {
    return [{ tag: { value: "Queued", color: Color.Purple } }];
  }
  if (status === "done") {
    const label = row.elapsed_sec ? `Done · ${Math.round(row.elapsed_sec)}s` : "Done";
    return [{ tag: { value: label, color: Color.Green } }];
  }
  return [{ tag: { value: status, color: Color.Red } }];
}

function statusIcon(row: PhospheneJobRow): { source: Icon; tintColor: Color } {
  const status = (row.status || "queued").toLowerCase();
  if (status === "running") {
    return { source: Icon.Clock, tintColor: Color.Blue };
  }
  if (status === "queued") {
    return { source: Icon.Hourglass, tintColor: Color.Purple };
  }
  if (status === "done") {
    return { source: Icon.CheckCircle, tintColor: Color.Green };
  }
  return { source: Icon.XMarkCircle, tintColor: Color.Red };
}

function buildJobDetailMarkdown(row: PhospheneJobRow, files: string[]): string {
  const lines: string[] = [];
  const primaryImage = files.find((f) => IMAGE_EXTENSIONS.has(path.extname(f).toLowerCase()) && fs.existsSync(f));
  if (primaryImage) {
    lines.push(`![Rendered Preview](file://${encodeURI(primaryImage)})`, "");
  }

  lines.push(`### ${describeJobKind(row)}`);
  const promptText = row.params?.prompt || row.params?.text || row.params?.music_style;
  if (promptText) {
    lines.push("", promptText.trim());
  }

  if (row.error) {
    lines.push("", `**Error:** ${row.error}`);
  }
  if (files.length > 0) {
    lines.push("", "**Rendered Files:**");
    for (const file of files) {
      lines.push(`- \`${file}\``);
    }
  }
  return lines.join("\n");
}

export function RenderJobsView({ highlightJobId }: { highlightJobId?: string }) {
  const [snapshot, setSnapshot] = useState<PhospheneJobsSnapshot | null>(null);
  const [notRunningMsg, setNotRunningMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [showDetail, setShowDetail] = useState<boolean>(true);
  const mountedRef = useRef<boolean>(true);

  const refresh = useCallback(async (quiet = false) => {
    if (!quiet) {
      setIsLoading(true);
    }
    try {
      const next = await listStudioJobs();
      if (!mountedRef.current) return;
      setSnapshot(next);
      setNotRunningMsg(null);
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof PhospheneNotRunningError) {
        setSnapshot(null);
        setNotRunningMsg(err.message);
      } else {
        await showToast({
          style: Toast.Style.Failure,
          title: "Could not read Phosphene jobs",
          message: err instanceof Error ? err.message : String(err),
        });
      }
    } finally {
      if (mountedRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void refresh(false);
    return () => {
      mountedRef.current = false;
    };
  }, [refresh]);

  useEffect(() => {
    if (!snapshot) {
      return;
    }
    const hasActive = snapshot.running.length > 0 || snapshot.queued.length > 0;
    if (!hasActive) {
      return;
    }
    const timer = setInterval(() => {
      void refresh(true);
    }, 3000);
    return () => clearInterval(timer);
  }, [snapshot, refresh]);

  if (notRunningMsg !== null) {
    return <NotRunningView errorMessage={notRunningMsg} onRetry={() => void refresh(false)} />;
  }

  const appPath = findInstalledPhospheneApp();
  const studioUrl = snapshot?.studio.url;
  const planBadge = snapshot?.studio.info.pro?.active ? "Pro" : "Free";
  const studioVersion = snapshot?.studio.info.version ? `v${snapshot.studio.info.version}` : "Local Studio";

  async function handleOpenStudio() {
    try {
      if (appPath) {
        await open(appPath);
      } else if (studioUrl) {
        await open(studioUrl);
      }
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not open Phosphene Studio",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  async function handleStopJob(jobId: string) {
    if (!studioUrl) return;
    if (
      !(await confirmAlert({
        title: "Stop Render?",
        message: `This will stop render job ${jobId} in Phosphene.`,
        primaryAction: {
          title: "Stop Render",
          style: Alert.ActionStyle.Destructive,
        },
      }))
    ) {
      return;
    }
    try {
      await stopStudioJob(studioUrl, jobId);
      await showToast({
        style: Toast.Style.Success,
        title: "Requested render stop",
        message: jobId,
      });
      await refresh(true);
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not stop render",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  function renderItem(row: PhospheneJobRow) {
    const files = extractJobOutputFiles(row).filter((f) => fs.existsSync(f));
    const primaryFile = files[0];
    const promptText = row.params?.prompt || row.params?.text || row.params?.music_style || "";

    return (
      <List.Item
        key={row.id}
        id={row.id}
        icon={statusIcon(row)}
        title={describeJobTitle(row)}
        subtitle={showDetail ? undefined : describeJobKind(row)}
        accessories={showDetail ? undefined : statusAccessory(row)}
        detail={
          <List.Item.Detail
            markdown={buildJobDetailMarkdown(row, files)}
            metadata={
              <List.Item.Detail.Metadata>
                <List.Item.Detail.Metadata.Label title="Job ID" text={row.id} />
                <List.Item.Detail.Metadata.Label title="Engine" text={describeJobKind(row)} />
                <List.Item.Detail.Metadata.Label title="Status" text={row.status || "queued"} />
                {row.progress?.pct !== undefined && (
                  <List.Item.Detail.Metadata.Label
                    title="Progress"
                    text={`${Math.round(row.progress.pct)}% ${row.progress.phase_label || ""}`.trim()}
                  />
                )}
                {row.elapsed_sec !== undefined && (
                  <List.Item.Detail.Metadata.Label title="Render Time" text={`${row.elapsed_sec.toFixed(1)} s`} />
                )}
                {row.params?.aspect && (
                  <List.Item.Detail.Metadata.Label title="Aspect Ratio" text={String(row.params.aspect)} />
                )}
                <List.Item.Detail.Metadata.Separator />
                <List.Item.Detail.Metadata.Label title="Phosphene Studio" text={`${studioVersion} (${planBadge})`} />
              </List.Item.Detail.Metadata>
            }
          />
        }
        actions={
          <ActionPanel>
            {primaryFile && (
              <ActionPanel.Section title="Rendered File">
                <Action.ShowInFinder title="Open in Finder" path={primaryFile} />
                <Action.Open title="Open / Quick Look File" target={primaryFile} />
                <Action.CopyToClipboard
                  title="Copy File"
                  content={{ file: primaryFile }}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
                <Action.CopyToClipboard title="Copy File Path" content={primaryFile} />
              </ActionPanel.Section>
            )}
            <ActionPanel.Section title="Studio Controls">
              <Action
                title="Open Phosphene Studio"
                icon={Icon.AppWindow}
                onAction={handleOpenStudio}
                shortcut={Keyboard.Shortcut.Common.Open}
              />
              {studioUrl && <Action.OpenInBrowser title="Open Studio in Browser" url={studioUrl} />}
              {row.group === "running" && (
                <Action
                  title="Stop Render"
                  icon={Icon.Stop}
                  style={Action.Style.Destructive}
                  onAction={() => void handleStopJob(row.id)}
                />
              )}
              <Action
                title={showDetail ? "Hide Preview Pane" : "Show Preview Pane"}
                icon={Icon.Sidebar}
                onAction={() => setShowDetail((v) => !v)}
                shortcut={{ modifiers: ["cmd"], key: "d" }}
              />
              <Action
                title="Refresh Jobs"
                icon={Icon.ArrowClockwise}
                onAction={() => void refresh(false)}
                shortcut={Keyboard.Shortcut.Common.Refresh}
              />
            </ActionPanel.Section>
            <ActionPanel.Section title="Prompt & Links">
              {promptText && <Action.CopyToClipboard title="Copy Prompt" content={promptText} />}
              <Action.OpenInBrowser title="Apple Silicon Benchmarks" url={PHOSPHENE_BENCHMARKS_URL} />
              <Action.OpenInBrowser title="Agent Tools & API Docs" url={PHOSPHENE_DOCS_URL} />
              <Action.OpenInBrowser title="Download Phosphene Updates" url={PHOSPHENE_DOWNLOAD_URL} />
              <Action title="Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  }

  const totalCount = (snapshot?.running.length || 0) + (snapshot?.queued.length || 0) + (snapshot?.history.length || 0);

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showDetail && totalCount > 0}
      selectedItemId={highlightJobId}
      searchBarPlaceholder={`Filter local Phosphene renders (${studioVersion} · ${planBadge})`}
    >
      {snapshot && totalCount === 0 ? (
        <List.EmptyView
          icon={Icon.Stars}
          title="No Local Renders Queued Yet"
          description={`Connected to Phosphene ${studioVersion} (${planBadge}) at ${snapshot.studio.url}. Use Make Image, Make Video, or Make Speech or Music to render offline on this Mac.`}
          actions={
            <ActionPanel>
              <Action title="Open Phosphene Studio" icon={Icon.AppWindow} onAction={handleOpenStudio} />
              {studioUrl && <Action.OpenInBrowser title="Open Studio in Browser" url={studioUrl} />}
              <Action title="Refresh Jobs" icon={Icon.ArrowClockwise} onAction={() => void refresh(false)} />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {snapshot && snapshot.running.length > 0 && (
            <List.Section
              title="Running Now"
              subtitle={snapshot.paused ? "Queue Paused" : `${snapshot.running.length} active`}
            >
              {snapshot.running.map(renderItem)}
            </List.Section>
          )}
          {snapshot && snapshot.queued.length > 0 && (
            <List.Section title="Queued" subtitle={`${snapshot.queued.length} waiting`}>
              {snapshot.queued.map(renderItem)}
            </List.Section>
          )}
          {snapshot && snapshot.history.length > 0 && (
            <List.Section title="Completed & Recent" subtitle={`${snapshot.history.length} recent`}>
              {snapshot.history.map(renderItem)}
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}

export default function RenderJobsCommand() {
  return <RenderJobsView />;
}
