import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { useEffect, useRef, useState } from "react";
import { environment } from "@raycast/api";
import { logger } from "@chrismessina/raycast-logger";
import { downloadMeta, type Download } from "./lib/download-status.js";
import { isAudioFile, pruneThumbnails, remoteThumbnail, saveVideoFrame, thumbnailFile } from "./lib/thumbnail-files.js";
import { getffmpegPath, getffprobePath } from "./utils.js";

const log = logger.child("[thumbnails]");

// Not the assets folder, which an extension update replaces.
const THUMBNAILS_DIR = path.join(environment.supportPath, "thumbnails");

// A download's picture from the web, else the frame saved for it.
function thumbnailParts(status: Download): { remote?: string; file?: string } {
  const remote = remoteThumbnail(downloadMeta(status));
  if (remote) return { remote };
  const file = thumbnailFile(THUMBNAILS_DIR, status.id);
  return fs.existsSync(file) ? { file } : {};
}

// The image for a download: a web link, or the path of its saved frame.
export function thumbnailSource(status: Download): string | undefined {
  const { remote, file } = thumbnailParts(status);
  return remote ?? file;
}

// The same image, as a URL for Markdown.
export function thumbnailImage(status: Download): string | undefined {
  const { remote, file } = thumbnailParts(status);
  return remote ?? (file && `${pathToFileURL(file).href}?raycast-height=180`);
}

// A playlist row keeps only its last file, which isn't the video it's named
// after, so it gets no frame.
function needsThumbnail(status: Download): boolean {
  return (
    status.state === "completed" &&
    !!status.outputPath &&
    (status.itemCount ?? 1) <= 1 &&
    downloadMeta(status).medium !== "Audio" &&
    !isAudioFile(status.outputPath ?? "") &&
    !thumbnailImage(status) &&
    fs.existsSync(status.outputPath)
  );
}

// Makes the missing thumbnails for finished downloads, one at a time, and
// deletes those of downloads removed from the list. Renders again as each one
// is ready. A video that fails isn't tried again until the view is reopened.
export function useThumbnails(items: Download[], isLoading: boolean): void {
  const [, setMade] = useState(0);
  const tried = useRef(new Set<string>());
  const queue = useRef(Promise.resolve());
  const closed = useRef(false);
  const listed = useRef(new Set<string>());

  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
    };
  }, []);

  useEffect(() => {
    if (isLoading) return;
    listed.current = new Set(items.map((item) => item.id));
    try {
      pruneThumbnails(THUMBNAILS_DIR, [...listed.current]);
    } catch (error) {
      log.warn("Could not delete old thumbnails", error);
    }
    for (const status of items) {
      const video = status.outputPath;
      if (!video || tried.current.has(status.id) || !needsThumbnail(status)) continue;
      tried.current.add(status.id);
      queue.current = queue.current.then(async () => {
        // Removed from the list while it waited.
        if (closed.current || !listed.current.has(status.id)) return;
        try {
          const tools = { ffmpegPath: getffmpegPath(), ffprobePath: getffprobePath() };
          const file = thumbnailFile(THUMBNAILS_DIR, status.id);
          await saveVideoFrame(tools, video, file);
          // Removed while the frame was being made.
          if (!listed.current.has(status.id)) fs.rmSync(file, { force: true });
          setMade((count) => count + 1);
        } catch (error) {
          // The sidebar just has no picture.
          log.warn("Could not make a thumbnail", error);
        }
      });
    }
  }, [items, isLoading]);
}
