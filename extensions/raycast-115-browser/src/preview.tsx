import { Action, ActionPanel, Detail, Icon, List } from "@raycast/api";
import { useEffect, useState } from "react";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DriveError, imageExtension, inlineText, previewInfo, videoPlayer, webFolder } from "./drive";
import type { Entry, readPreview } from "./drive";

type View =
  { kind: "inline"; markdown: string } | { kind: "local"; path: string } | { kind: "notice"; markdown: string };

export function FilePreview({
  entry,
  folder,
  load,
}: {
  entry: Entry;
  folder: string;
  load: (signal: AbortSignal) => ReturnType<typeof readPreview>;
}) {
  const info = previewInfo(entry);
  const [view, setView] = useState<View>();
  const [version, retry] = useState(0);
  const player = info?.kind === "video" ? videoPlayer(entry) : undefined;
  const eligible = info && info.limit > 0 && !!entry.pickcode && (entry.size === undefined || entry.size <= info.limit);
  useEffect(() => {
    if (!eligible) return;
    let directory: string | undefined;
    const stop = new AbortController();
    setView(undefined);
    const clean = async () => {
      if (directory) await rm(directory, { force: true, recursive: true }).catch(() => {});
    };
    async function read() {
      try {
        const result = await load(stop.signal);
        if (stop.signal.aborted) return;
        if (result.kind === "text") {
          setView({ kind: "inline", markdown: inlineText(result.buffer) });
        } else {
          const ext = result.kind === "image" ? imageExtension(result.buffer) : result.ext;
          directory = await mkdtemp(join(tmpdir(), "raycast-115-preview-"));
          const path = join(directory, "preview." + ext);
          if (!stop.signal.aborted) {
            await writeFile(path, result.buffer, { mode: 0o600, signal: stop.signal });
            if (!stop.signal.aborted) setView({ kind: "local", path });
          }
        }
      } catch (err) {
        if (!stop.signal.aborted) {
          const message = err instanceof DriveError ? err.message : "无法生成预览，可重试或在 115 网页查看。";
          setView({ kind: "notice", markdown: "## 暂时无法预览\n\n" + message });
        }
        await clean();
      } finally {
        if (stop.signal.aborted) await clean();
      }
    }
    void read();
    return () => {
      stop.abort();
      void clean();
    };
  }, [eligible, load, version]);

  const folderAction = <Action.OpenInBrowser title="在 115 网页打开所在文件夹" url={webFolder(folder)} />;
  const copy = <Action.CopyToClipboard title="复制文件名" content={entry.name} />;
  if (view?.kind === "local") {
    return (
      <List navigationTitle="文件预览" searchBarPlaceholder="按 Return 打开快速查看" isShowingDetail>
        <List.Item
          title={entry.name}
          subtitle="按 Return 快速查看"
          icon={Icon.Eye}
          quickLook={{ path: view.path, name: entry.name }}
          detail={
            <List.Item.Detail
              markdown={"## 已准备好预览\n\n按 **Return** 打开 macOS 快速查看。退出此预览后，插件会清理临时文件。"}
            />
          }
          actions={
            <ActionPanel>
              <Action.ToggleQuickLook title="快速查看" />
              {folderAction}
              {copy}
            </ActionPanel>
          }
        />
      </List>
    );
  }
  const fallback =
    info?.kind === "video"
      ? "## 视频预览\n\n在 115 网页播放器中在线播放，不会下载原文件。浏览器可能需要单独登录，播放取决于 115 的权限和文件状态。"
      : info && info.limit && entry.size !== undefined && entry.size > info.limit
        ? "## 文件过大\n\n为避免下载大文件，请在 115 网页查看。"
        : "## 此文件请在 115 网页查看\n\n此格式不支持本地预览，或 115 没有提供预览标识。";
  return (
    <Detail
      navigationTitle={entry.name}
      isLoading={!!eligible && !view}
      markdown={view?.markdown ?? (eligible ? "正在从 115 读取预览…" : fallback)}
      actions={
        <ActionPanel>
          {player ? <Action.OpenInBrowser title="在 115 播放视频" url={player} /> : null}
          {view?.kind === "notice" ? (
            <Action title="重试预览" icon={Icon.ArrowClockwise} onAction={() => retry(version + 1)} />
          ) : null}
          {folderAction}
          {copy}
        </ActionPanel>
      }
    />
  );
}
