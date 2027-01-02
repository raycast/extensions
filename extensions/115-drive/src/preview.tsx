import { Action, ActionPanel, Detail, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef } from "react";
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
  const abortable = useRef<AbortController | null>(null);
  const player = info?.kind === "video" ? videoPlayer(entry) : undefined;
  const eligible = info && info.limit > 0 && !!entry.pickcode && (entry.size === undefined || entry.size <= info.limit);
  const {
    data: view,
    isLoading,
    revalidate,
  } = usePromise(
    async (): Promise<View> => {
      const signal = abortable.current!.signal;
      try {
        const result = await load(signal);
        signal.throwIfAborted();
        if (result.kind === "text") return { kind: "inline", markdown: inlineText(result.buffer) };
        const ext = result.kind === "image" ? imageExtension(result.buffer) : result.ext;
        const directory = await mkdtemp(join(tmpdir(), "raycast-115-preview-"));
        const path = join(directory, "preview." + ext);
        const clean = () => void rm(directory, { force: true, recursive: true }).catch(() => {});
        try {
          signal.throwIfAborted();
          await writeFile(path, result.buffer, { mode: 0o600, signal });
          signal.throwIfAborted();
          signal.addEventListener("abort", clean, { once: true });
          return { kind: "local", path };
        } catch (error) {
          clean();
          throw error;
        }
      } catch (error) {
        const message = error instanceof DriveError ? error.message : "Try again or open the file on the 115 website.";
        return { kind: "notice", markdown: "## Preview Unavailable\n\n" + message };
      }
    },
    [],
    { abortable, execute: !!eligible },
  );

  const folderAction = <Action.OpenInBrowser title="Open Containing Folder in Browser" url={webFolder(folder)} />;
  const copy = <Action.CopyToClipboard title="Copy File Name" content={entry.name} />;
  const retry = view?.kind === "notice" && (
    <Action title="Retry Preview" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />
  );
  if (eligible && info.kind !== "text") {
    const ready = view?.kind === "local";
    return (
      <List navigationTitle="File Preview" isLoading={isLoading} filtering={false} isShowingDetail>
        <List.Item
          title={entry.name}
          subtitle={ready ? "Press Return for Quick Look" : undefined}
          icon={Icon.Eye}
          quickLook={ready ? { path: view.path, name: entry.name } : undefined}
          detail={
            <List.Item.Detail
              markdown={
                ready
                  ? "## Preview Ready\n\nPress **Return** to open Quick Look. The temporary copy is removed when you leave this preview."
                  : (view?.markdown ?? "Loading preview from 115…")
              }
            />
          }
          actions={
            <ActionPanel>
              {ready && <Action.ToggleQuickLook title="Quick Look" />}
              {retry}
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
      ? "## Video Preview\n\nStream the video in the 115 web player. You may need to sign in separately in your browser."
      : info && info.limit && entry.size !== undefined && entry.size > info.limit
        ? "## File Too Large\n\nOpen this file on the 115 website to avoid downloading a large preview."
        : "## Open in 115\n\nLocal preview is unavailable for this format or the file has no preview ID.";
  return (
    <Detail
      navigationTitle={entry.name}
      isLoading={isLoading}
      markdown={(view?.kind !== "local" && view?.markdown) || (eligible ? "Loading preview from 115…" : fallback)}
      actions={
        <ActionPanel>
          {player ? <Action.OpenInBrowser title="Play Video in 115" url={player} /> : null}
          {retry}
          {folderAction}
          {copy}
        </ActionPanel>
      }
    />
  );
}
