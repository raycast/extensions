import { useMemo, useState } from "react";
import fs from "node:fs";
import os from "node:os";
import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Icon,
  Image,
  Keyboard,
  List,
  Toast,
  environment,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import {
  Diagnostics,
  LinkTest,
  OptionalTool,
  optionalToolText,
  ToolCheck,
  diagnosticsReport,
  summary,
  toolVerdict,
  withoutHome,
} from "../lib/doctor.js";
import { errorSummary } from "../lib/run.js";
import { probeToolVersion } from "../lib/tool-freshness.js";
import { TOOL_INFO, ToolId, toolInfoFor } from "../lib/tools.js";
import { displayVersion } from "../lib/tool-status.js";
import { fetchVideoInfo } from "../lib/ytdlp.js";
import { saveModeLabel } from "../lib/filetype.js";
import { limitLines } from "../lib/limits.js";
import { fileNameSetting, ytdlpConfigUsed } from "../lib/config.js";
import { fileNameLine } from "../lib/file-name.js";
import { managerSetup, packageManagerPath } from "../lib/package-manager.js";
import { destinationIssue } from "../lib/destination.js";
import { resetWingetPackagesCache } from "../lib/binary.js";
import {
  downloadPath,
  markdownPath,
  getDenoPath,
  getGalleryDlPath,
  getIdleTimeoutMs,
  getMonolithPath,
  getffmpegPath,
  getffprobePath,
  getytdlPath,
} from "../utils.js";
import Updater from "./updater.js";
import Installer from "./installer.js";
import { runtimeFor } from "../lib/tool-setup.js";
import { parseSponsorCut, sponsorCutTitle } from "../lib/sponsorblock.js";
import { resolveBinary } from "../lib/binary.js";
import {
  DESERTANT,
  DESERTANT_INSTALL_COMMAND,
  LOCAL_PREFERENCE,
  desertantModelReady,
  desertantVersion,
  localTranscriptPlatform,
  thisComputer,
} from "../lib/local-transcript.js";
import { whisperRoot } from "../lib/local-speech.js";
import { hasNvidiaGpu, installedSpeech } from "../lib/whisper.js";

/** A short, old, public video: reading its details shows whether yt-dlp, Deno and the network work together. */
const TEST_LINK = "https://www.youtube.com/watch?v=jNQXAC9IVRw";

/** Where bug reports for Store extensions go, with this extension filled in. */
const ISSUE_URL =
  "https://github.com/raycast/extensions/issues/new?template=extension_bug_report.yml&extension-url=https%3A%2F%2Fwww.raycast.com%2FStheno%2Fthe-downloader&title=%5BThe+Downloader%5D+";

type Row = { id: string; tool: ToolId; path: () => string; preference?: string };

function rows(): Row[] {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  return [
    { id: "yt-dlp", tool: "yt-dlp", path: getytdlPath, preference: prefs.ytdlPath },
    { id: "ffmpeg", tool: "ffmpeg", path: getffmpegPath, preference: prefs.ffmpegPath },
    { id: "ffprobe", tool: "ffmpeg", path: getffprobePath, preference: prefs.ffprobePath },
    { id: "deno", tool: "deno", path: getDenoPath, preference: prefs.denoPath },
    { id: "gallery-dl", tool: "gallery-dl", path: getGalleryDlPath, preference: prefs.galleryDlPath },
    { id: "monolith", tool: "monolith", path: getMonolithPath, preference: prefs.monolithPath },
  ];
}

/** Where a tool is and whether it's there: known at once. Its version is asked for afterwards. */
function locateTool(row: Row): ToolCheck {
  const path = row.path();
  const found = fs.existsSync(path);
  return {
    id: row.id,
    purpose: row.id === "ffprobe" ? "Reads a file's streams for ffmpeg and yt-dlp" : TOOL_INFO[row.tool].purpose,
    path,
    found,
    fromPreference: !!row.preference?.trim() && fs.existsSync(row.preference.trim()),
    checking: found,
  };
}

async function checkFolders() {
  const targets = [{ title: "Download Folder", path: downloadPath, allowNew: false }];
  if (markdownPath !== downloadPath) targets.push({ title: "Markdown Folder", path: markdownPath, allowNew: true });
  return Promise.all(
    targets.map(async (target) => ({
      ...target,
      issue: await destinationIssue(target.path, undefined, target.allowNew),
    })),
  );
}

function systemName(): string {
  const name = process.platform === "darwin" ? "macOS" : process.platform === "win32" ? "Windows" : process.platform;
  return `${name} ${os.release()} (${os.arch()})`;
}

/** What transcribes videos without captions here, for its row. */
const localToolRow = () => ({
  id: whisperRoot() ? "Whisper" : DESERTANT,
  purpose: `Transcribes videos without captions on ${thisComputer()} (optional)`,
});

/**
 * The tool of Transcript: Transcribe Locally Without Captions, where one can run: found or not, its version and
 * whether its speech model is downloaded. Whisper (Windows) downloads itself on first use; desertant (a Mac with
 * Apple Silicon) is asked with `--version` and `info voz --json`, which read only what is on the computer.
 */
async function checkLocalTool(): Promise<OptionalTool | undefined> {
  if (!localTranscriptPlatform()) return undefined;
  const root = whisperRoot();
  if (root) {
    const installed = installedSpeech(root, await hasNvidiaGpu());
    if (!installed) {
      return {
        ...localToolRow(),
        path: root,
        found: false,
        downloadsItself: "Downloads itself the first time it's used",
      };
    }
    const version = `large-v3-turbo on the ${installed.gpu ? "NVIDIA graphics card" : "processor"}`;
    return { ...localToolRow(), path: installed.cli, found: true, version, model: "downloaded" };
  }
  const toolPath = resolveBinary(DESERTANT);
  const base = { ...localToolRow(), path: toolPath };
  if (!fs.existsSync(toolPath)) return { ...base, found: false };
  const [version, ready] = await Promise.all([desertantVersion(toolPath), desertantModelReady(toolPath)]);
  return {
    ...base,
    found: true,
    version,
    model: ready === true ? "downloaded" : ready === false ? "missing" : "unknown",
  };
}

/** Settings that change how downloads run. */
function settings(): Diagnostics["settings"] {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  const onOff = (value: unknown) => (value ? "on" : "off");
  return [
    { label: "Cookies from Browser", value: prefs.cookiesFromBrowser || "none" },
    { label: "Video: Browser Cookies", value: onOff(prefs.videoCookies) },
    { label: "Video: Metadata", value: onOff(prefs.videoEmbedMetadata) },
    { label: "Video: SponsorBlock", value: sponsorCutTitle(parseSponsorCut(prefs.videoSponsorBlock)) },
    { label: "Video: File Name", value: fileNameText() },
    { label: "Webpage: Save Mode", value: saveModeLabel(prefs.webpageSaveMode) },
    { label: "Force IPv4", value: onOff(prefs.forceIpv4) },
    { label: "yt-dlp Config", value: ytdlpConfigUsed() ? "Used" : "Ignored" },
    ...(localTranscriptPlatform() ? [{ label: LOCAL_PREFERENCE, value: onOff(prefs.transcriptLocal) }] : []),
    { label: "Network Idle Timeout", value: `${Math.round(getIdleTimeoutMs() / 1000)}s` },
    { label: "Check for Tool Updates", value: onOff(prefs.checkToolUpdates) },
    ...limitLines().map((line) => ({
      label: `Limits: ${line.label}`,
      value: line.unreadable ? `${line.value} (default: the preference isn't a number)` : line.value,
    })),
  ];
}

/** The file name template in force, and the typed text when it couldn't be used (as a limit's is). */
function fileNameText(): string {
  const line = fileNameLine(fileNameSetting());
  return line.unusable
    ? `${line.value} (default: “${line.unusable.typed}” can't be used: ${line.unusable.reason})`
    : line.value;
}

const STATE_COLOR = {
  ok: Color.Green,
  old: Color.Yellow,
  broken: Color.Red,
  timeout: Color.Yellow,
  missing: Color.SecondaryText,
  checking: Color.Blue,
} as const;
const STATE_ICON = {
  ok: Icon.CheckCircle,
  old: Icon.ArrowUpCircle,
  broken: Icon.XMarkCircle,
  timeout: Icon.Clock,
  missing: Icon.Circle,
  checking: Icon.CircleProgress,
} as const;

type Located = { row: Row; tool: ToolCheck };

/** The versions of the found tools in `list`, by id. */
async function readVersions(list: Located[]) {
  const wanted = list.filter(({ tool }) => tool.found);
  const read = await Promise.all(
    wanted.map(async ({ row, tool }) => [tool.id, await probeToolVersion(tool.path, row.tool)] as const),
  );
  return Object.fromEntries(read);
}

/**
 * Check Tools: every command-line tool The Downloader uses, where it was
 * found and which version runs, plus a report to paste into a bug report.
 */
export function Doctor() {
  const [linkTest, setLinkTest] = useState<LinkTest>();
  const [testing, setTesting] = useState(false);
  // Bumped by Check Again: the tools are looked for anew and their versions asked for again.
  const [run, setRun] = useState(0);
  const manager = usePromise(packageManagerPath);
  const setup = managerSetup();

  // Where each tool is: known at once.
  const located = useMemo(() => rows().map((row) => ({ row, tool: locateTool(row) })), [run]);
  // The versions are asked for afterwards, and again whenever the tools were looked for anew.
  const versions = usePromise(
    ({ list }: { list: Located[]; run: number }) => readVersions(list),
    [{ list: located, run }],
  );
  const tools: ToolCheck[] = located.map(({ tool }) => {
    if (!tool.found) return tool;
    return { ...tool, ...versions.data?.[tool.id], checking: versions.isLoading };
  });

  const now = Date.now();
  const home = os.homedir();
  const folders = usePromise(checkFolders);
  // Asked again by Check Again (its revalidate).
  const localTool = usePromise(checkLocalTool);
  const optional: OptionalTool[] = localTool.data
    ? [localTool.data]
    : localTranscriptPlatform() && localTool.isLoading
      ? [{ ...localToolRow(), path: "", found: true, checking: true }]
      : [];
  const folder = { path: downloadPath, writable: !!folders.data && !folders.data[0].issue };
  const diagnostics: Diagnostics = {
    system: systemName(),
    raycast: environment.raycastVersion,
    node: process.version,
    tools,
    optional: optional.filter((tool) => !tool.checking),
    folder,
    settings: settings(),
    linkTest,
  };

  async function testLink() {
    if (testing) return;
    const ytdlPath = getytdlPath();
    if (!fs.existsSync(ytdlPath)) {
      await showToast({ style: Toast.Style.Failure, title: "yt-dlp Is Not Installed" });
      return;
    }
    setTesting(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Reading a Test Link",
      message: "youtube.com",
    });
    const startedAt = Date.now();
    const denoPath = getDenoPath();
    const prefs = getPreferenceValues<ExtensionPreferences>();
    let result: LinkTest;
    try {
      const video = await fetchVideoInfo(ytdlPath, TEST_LINK, !!prefs.forceIpv4, runtimeFor(TEST_LINK, denoPath), {
        timeoutMs: getIdleTimeoutMs(),
        // As a download reads it: a config file that breaks downloads breaks this test too.
        useConfig: ytdlpConfigUsed(),
      });
      result = { ok: true, detail: `“${video.title}”, ${video.formats?.length ?? 0} formats`, seconds: 0 };
    } catch (error) {
      result = {
        ok: false,
        detail: errorSummary(error instanceof Error ? error.message : String(error), 300),
        seconds: 0,
      };
    }
    result.seconds = (Date.now() - startedAt) / 1000;
    setLinkTest(result);
    setTesting(false);
    toast.style = result.ok ? Toast.Style.Success : Toast.Style.Failure;
    toast.title = result.ok ? "The Test Link Was Read" : "The Test Link Failed";
    toast.message = result.detail;
  }

  function checkAgain() {
    resetWingetPackagesCache();
    setRun((count) => count + 1);
    return Promise.all([manager.revalidate(), folders.revalidate(), localTool.revalidate()]).then(() => undefined);
  }
  const missing = tools.filter((tool) => !tool.found).map((tool) => tool.id);
  const shared = (
    <>
      <ActionPanel.Section>
        <Action
          title="Copy Diagnostics"
          icon={Icon.Clipboard}
          shortcut={Keyboard.Shortcut.Common.Copy}
          onAction={async () => {
            const checked = folders.data ?? (await checkFolders());
            await Clipboard.copy(
              diagnosticsReport(
                { ...diagnostics, folder: { path: downloadPath, writable: !checked[0].issue } },
                Date.now(),
                home,
              ),
            );
            await showToast({ style: Toast.Style.Success, title: "Diagnostics Copied" });
          }}
        />
        <Action title="Read a Test Link" icon={Icon.Network} onAction={testLink} />
        <Action
          title="Check Again"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={checkAgain}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        {missing.length > 1 && (
          <Action.Push
            title="Install All Missing Tools"
            icon={Icon.Download}
            target={<Installer tools={missing} />}
            onPop={checkAgain}
          />
        )}
        <Action.Push title="Update Libraries" icon={Icon.Hammer} target={<Updater />} />
        <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        <Action.OpenInBrowser title="Report a Problem" icon={Icon.Bug} url={ISSUE_URL} />
      </ActionPanel.Section>
    </>
  );

  const fileNameNow = fileNameLine(fileNameSetting());

  const testIcon: Image.ImageLike = testing
    ? { source: Icon.CircleProgress, tintColor: Color.Blue }
    : linkTest
      ? linkTest.ok
        ? { source: Icon.CheckCircle, tintColor: Color.Green }
        : { source: Icon.XMarkCircle, tintColor: Color.Red }
      : { source: Icon.Network, tintColor: Color.SecondaryText };

  return (
    <List isLoading={tools.some((tool) => tool.checking) || testing} searchBarPlaceholder="Search tools">
      <List.Section title="Tools" subtitle={summary(tools, now)}>
        {tools.map((tool) => {
          const verdict = toolVerdict(tool, now);
          return (
            <List.Item
              key={tool.id}
              title={tool.id === "ffprobe" ? "ffprobe" : toolInfoFor(tool.id).name}
              subtitle={tool.purpose}
              icon={{ source: STATE_ICON[verdict.state], tintColor: STATE_COLOR[verdict.state] }}
              accessories={[
                ...(tool.fromPreference ? [{ icon: Icon.Gear, tooltip: "Its path is set in preferences" }] : []),
                ...(tool.version ? [{ text: displayVersion(tool.version), tooltip: tool.version }] : []),
                {
                  tag: { value: verdict.label, color: STATE_COLOR[verdict.state] },
                  tooltip: verdict.detail ?? withoutHome(tool.path, home),
                },
              ]}
              actions={
                <ActionPanel>
                  {!tool.found && (
                    <Action.Push
                      title={`Install ${toolInfoFor(tool.id).name}`}
                      icon={Icon.Download}
                      target={<Installer tools={[tool.id]} />}
                      onPop={checkAgain}
                    />
                  )}
                  {verdict.state === "timeout" && (
                    <Action title="Retry Version Checks" icon={Icon.ArrowClockwise} onAction={checkAgain} />
                  )}
                  {verdict.state === "broken" && (
                    <Action
                      title="Change Tool Path in Preferences"
                      icon={Icon.Gear}
                      onAction={openExtensionPreferences}
                    />
                  )}
                  {verdict.state === "old" && (
                    <Action.Push
                      title="Review Tool Updates"
                      icon={Icon.Hammer}
                      target={<Updater />}
                      onPop={checkAgain}
                    />
                  )}
                  {shared}
                  <ActionPanel.Section>
                    <Action.CopyToClipboard
                      title="Copy Path"
                      content={tool.path}
                      shortcut={Keyboard.Shortcut.Common.CopyPath}
                    />
                    {tool.found && <Action.ShowInFinder path={tool.path} />}
                    {toolInfoFor(tool.id).homepage && (
                      <Action.OpenInBrowser title="Open Its Website" url={toolInfoFor(tool.id).homepage} />
                    )}
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
      {optional.length > 0 && (
        <List.Section title="Optional" subtitle="Nothing requires these">
          {optional.map((tool) => (
            <List.Item
              key={tool.id}
              title={tool.id}
              subtitle={tool.purpose}
              icon={
                tool.checking
                  ? { source: Icon.CircleProgress, tintColor: Color.Blue }
                  : tool.found
                    ? { source: Icon.CheckCircle, tintColor: Color.Green }
                    : { source: Icon.Circle, tintColor: Color.SecondaryText }
              }
              accessories={[
                ...(tool.model
                  ? [
                      {
                        text:
                          tool.model === "downloaded"
                            ? "Model Downloaded"
                            : tool.model === "missing"
                              ? "Model Not Downloaded"
                              : "Model Unknown",
                        tooltip: optionalToolText(tool),
                      },
                    ]
                  : []),
                ...(tool.version ? [{ text: tool.version.split(" ")[0], tooltip: tool.version }] : []),
                {
                  tag: {
                    value: tool.checking
                      ? "Checking…"
                      : tool.found
                        ? "Installed"
                        : tool.downloadsItself
                          ? "On First Use"
                          : "Not Installed",
                    color: tool.found && !tool.checking ? Color.Green : Color.SecondaryText,
                  },
                  tooltip: optionalToolText(tool),
                },
              ]}
              actions={
                <ActionPanel>
                  {!tool.found && !tool.downloadsItself && (
                    <Action.CopyToClipboard title="Copy Install Command" content={DESERTANT_INSTALL_COMMAND} />
                  )}
                  <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                  {shared}
                  {tool.found && tool.path && (
                    <ActionPanel.Section>
                      <Action.CopyToClipboard
                        title="Copy Path"
                        content={tool.path}
                        shortcut={Keyboard.Shortcut.Common.CopyPath}
                      />
                      <Action.ShowInFinder path={tool.path} />
                    </ActionPanel.Section>
                  )}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
      <List.Section title="Limits" subtitle="What the Limits preferences come to">
        {limitLines().map((line) => (
          <List.Item
            key={line.label}
            title={line.label}
            subtitle={line.unreadable ? `“${line.unreadable}” isn't a whole number, so the default applies` : undefined}
            icon={
              line.unreadable
                ? { source: Icon.ExclamationMark, tintColor: Color.Yellow }
                : { source: Icon.Gauge, tintColor: Color.SecondaryText }
            }
            accessories={[{ tag: { value: line.value, color: line.unreadable ? Color.Yellow : Color.SecondaryText } }]}
            actions={
              <ActionPanel>
                <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                {shared}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Downloads" subtitle="What other preferences come to">
        <List.Item
          title="File Name"
          subtitle={
            fileNameNow.unusable
              ? `“${fileNameNow.unusable.typed}” can't be used (${fileNameNow.unusable.reason}), so the default applies`
              : "Video: File Name"
          }
          icon={
            fileNameNow.unusable
              ? { source: Icon.ExclamationMark, tintColor: Color.Yellow }
              : { source: Icon.Document, tintColor: Color.SecondaryText }
          }
          accessories={[
            { tag: { value: fileNameNow.value, color: fileNameNow.unusable ? Color.Yellow : Color.SecondaryText } },
          ]}
          actions={
            <ActionPanel>
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              {shared}
            </ActionPanel>
          }
        />
        <List.Item
          title="yt-dlp Config"
          subtitle={
            ytdlpConfigUsed()
              ? "yt-dlp also reads its own configuration file"
              : "yt-dlp's own configuration file is left out"
          }
          icon={{ source: Icon.Gear, tintColor: Color.SecondaryText }}
          accessories={[{ tag: { value: ytdlpConfigUsed() ? "Used" : "Ignored", color: Color.SecondaryText } }]}
          actions={
            <ActionPanel>
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              {shared}
            </ActionPanel>
          }
        />
      </List.Section>
      <List.Section title="This Computer">
        <List.Item
          title={setup.name}
          subtitle={manager.data ? withoutHome(manager.data, home) : "For automatic tool installation"}
          icon={Icon.Terminal}
          accessories={[{ text: manager.isLoading ? "Checking…" : manager.data ? "Found" : "Not Found" }]}
          actions={
            <ActionPanel>
              {manager.data === null && <Action.OpenInBrowser title={setup.action} url={setup.url} />}
              {shared}
            </ActionPanel>
          }
        />
        <List.Item
          title="Test Link"
          subtitle={linkTest ? linkTest.detail : "Reads a short YouTube video's details with yt-dlp"}
          icon={testIcon}
          accessories={linkTest ? [{ text: `${linkTest.seconds.toFixed(1)}s` }] : [{ text: "Press ↵ to run" }]}
          actions={
            <ActionPanel>
              <Action title="Read a Test Link" icon={Icon.Network} onAction={testLink} />
              {shared}
            </ActionPanel>
          }
        />
        {folders.data?.map((target) => (
          <List.Item
            key={target.title}
            title={target.title}
            subtitle={withoutHome(target.path, home)}
            icon={
              target.issue
                ? { source: Icon.ExclamationMark, tintColor: Color.Red }
                : { source: Icon.Folder, tintColor: Color.Green }
            }
            accessories={[
              {
                tag: target.issue ? { value: "Check Folder", color: Color.Red } : { value: "OK", color: Color.Green },
                tooltip: target.issue,
              },
            ]}
            actions={
              <ActionPanel>
                {target.issue && (
                  <Action title="Change Folder in Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                )}
                {shared}
              </ActionPanel>
            }
          />
        ))}
        <List.Item
          title="System"
          subtitle={diagnostics.system}
          icon={Icon.ComputerChip}
          accessories={[{ text: `Raycast ${diagnostics.raycast}` }]}
          actions={<ActionPanel>{shared}</ActionPanel>}
        />
      </List.Section>
    </List>
  );
}
