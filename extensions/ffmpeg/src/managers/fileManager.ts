import { Cache, Clipboard, Toast, showHUD, showInFinder, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { filesize as fileSizeFormat } from "filesize";
import * as fs from "fs";
import * as path from "path";
import { Observable, observable } from "rct-state";
import { ActionType } from "../type/action";
import { FileType } from "../type/file";
import { LimitedMap } from "../utils/LimitedMap";
import {
  AudioActionError,
  AudioPreviewKind,
  LoudnessResult,
  MediaInfo,
  SectionList,
  executeFFmpegCommandAsync,
  fileInfoDataToMarkdown,
  formatDb,
  generateAudioPreviewImage,
  generatePreviewImage,
  getMediaInfo,
  loudnessToMarkdown,
  measureLoudness,
  normalizeLoudness,
  normalizePeak,
  trimSilence,
} from "../utils/ffmpeg";

const cache = new Cache();

enum CacheKey {
  displayPreviewImage = "displayPreviewImage",
  audioPreviewKind = "audioPreviewKind",
}

interface State {
  filePaths: string[];
  selectedFilePath: string;
  log: string;
  fileInfo: SectionList;
  fileSize: number;
  fileType: FileType;
  hasVideoStream: boolean;
  hasAudioStream: boolean;
  /**
   * running ffmpeg
   */
  processing: boolean;
  process: number;
  error: string;
  latestAction: ActionType;
  displayPreviewImage: boolean;
  previewImage: Record<string, string>;
  /** Loading the Finder selection (whole list) */
  loading: boolean;
  loadingDesc: string;
  /** Loading info for the selected row only; the list stays usable */
  detailLoading: boolean;
  /** Preview for audio-only files */
  audioPreviewKind: AudioPreviewKind;
  /** Measured loudness of the selected file, once measured */
  loudness: LoudnessResult | null;
}

const defaultState: State = {
  filePaths: [],
  selectedFilePath: "",
  log: "",
  fileInfo: [],
  fileSize: 0,
  fileType: FileType.other,
  hasVideoStream: false,
  hasAudioStream: false,
  processing: false,
  process: 0,
  error: "",
  latestAction: ActionType.none,
  displayPreviewImage: cache.get(CacheKey.displayPreviewImage) === "0" ? false : true,
  previewImage: {},
  loading: true,
  loadingDesc: "",
  detailLoading: false,
  audioPreviewKind: cache.get(CacheKey.audioPreviewKind) === "spectrogram" ? "spectrogram" : "waveform",
  loudness: null,
};

/** Wait before probing a file that isn't cached yet, so scrolling past rows doesn't start ffprobe for each one. */
const SELECTION_DEBOUNCE_MS = 120;

type FileEntry = { size: number; mtimeMs: number; info: MediaInfo };

const versionKey = (filePath: string, entry: { size: number; mtimeMs: number }) =>
  `${filePath}:${entry.size}:${entry.mtimeMs}`;

type JobContext = {
  filePath: string;
  entry: FileEntry;
  signal: AbortSignal;
  onProgress: (fraction: number) => void;
};

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function getTimeInSeconds(timeStr: string) {
  const [hours, minutes, seconds] = timeStr.split(":");
  return parseFloat(hours) * 3600 + parseFloat(minutes) * 60 + parseFloat(seconds);
}

class FileManager {
  state$: Observable<State> = observable(defaultState);
  previewImageCache = new LimitedMap<string, string>(20);
  private infoCache = new LimitedMap<string, FileEntry>(200);
  private previewFailed = new Set<string>();
  private loudnessCache = new LimitedMap<string, LoudnessResult>(200);
  private selectionToken = 0;
  private selectionAbort: AbortController | undefined;

  /**
   * Shows info for the selected file. Never blocks the extension: a newer selection
   * cancels the work of the previous one, and results are cached per file version.
   */
  selectFile = async (filePath: string) => {
    if (!filePath) {
      return;
    }
    const token = ++this.selectionToken;
    this.selectionAbort?.abort();
    const abort = new AbortController();
    this.selectionAbort = abort;
    const isCurrent = () => token === this.selectionToken;

    let stats: fs.Stats;
    try {
      stats = await fs.promises.stat(filePath);
    } catch {
      if (isCurrent()) {
        this.applyEntry(filePath, {
          size: 0,
          mtimeMs: 0,
          info: { type: FileType.other, hasVideoStream: false, hasAudioStream: false, sections: [] },
        });
      }
      return;
    }
    if (!isCurrent()) {
      return;
    }

    let entry = this.infoCache.get(filePath);
    if (!entry || entry.size !== stats.size || entry.mtimeMs !== stats.mtimeMs) {
      this.state$.batch(() => {
        // Clear the previous file's details together with the path, so nothing can mix the two
        this.state$.selectedFilePath.set(filePath);
        this.state$.fileSize.set(stats.size);
        this.state$.fileInfo.set([]);
        this.state$.fileType.set(FileType.other);
        this.state$.hasVideoStream.set(false);
        this.state$.hasAudioStream.set(false);
        this.state$.loudness.set(null);
        this.state$.detailLoading.set(true);
      });
      await delay(SELECTION_DEBOUNCE_MS);
      if (!isCurrent()) {
        return;
      }
      try {
        const info = await getMediaInfo(filePath, abort.signal);
        entry = { size: stats.size, mtimeMs: stats.mtimeMs, info };
        this.infoCache.set(filePath, entry);
      } catch {
        return; // cancelled by a newer selection
      }
      if (!isCurrent()) {
        return;
      }
    }

    this.applyEntry(filePath, entry);

    if (this.state$.displayPreviewImage.get() && (entry.info.hasVideoStream || entry.info.hasAudioStream)) {
      this.loadPreview(filePath, entry, abort.signal);
    }
  };

  private applyEntry = (filePath: string, entry: FileEntry) => {
    this.state$.batch(() => {
      this.state$.selectedFilePath.set(filePath);
      this.state$.fileSize.set(entry.size);
      this.state$.fileInfo.set(entry.info.sections);
      this.state$.fileType.set(entry.info.type);
      this.state$.hasVideoStream.set(entry.info.hasVideoStream);
      this.state$.hasAudioStream.set(entry.info.hasAudioStream);
      this.state$.loudness.set(this.loudnessCache.get(versionKey(filePath, entry)) ?? null);
      this.state$.detailLoading.set(false);
    });
  };

  private loadPreview = async (filePath: string, entry: FileEntry, signal: AbortSignal) => {
    // Video files show their first frame; audio-only files a waveform or spectrogram.
    const kind = entry.info.hasVideoStream ? "video" : this.state$.audioPreviewKind.get();
    const failedKey = `${kind}:${versionKey(filePath, entry)}`;
    if (this.previewFailed.has(failedKey)) {
      return;
    }
    const options = { filePath, size: entry.size, mtimeMs: entry.mtimeMs, signal };
    const previewImageFilePath =
      kind === "video" ? await generatePreviewImage(options) : await generateAudioPreviewImage({ ...options, kind });
    if (signal.aborted) {
      return;
    }
    if (!previewImageFilePath) {
      this.previewFailed.add(failedKey);
      return;
    }
    if (this.previewImageCache.get(filePath) !== previewImageFilePath) {
      this.previewImageCache.set(filePath, previewImageFilePath);
      this.state$.previewImage.set(Object.fromEntries(this.previewImageCache));
    }
  };

  getFileInfoMarkdown = () => {
    const filePath = this.state$.selectedFilePath.get();
    if (!filePath) {
      return "";
    }
    const fileInfo = [
      "# File Info\n\n",
      `- File Name: ${path.basename(filePath)}\n`,
      `- File Path: ${filePath}\n`,
      `- File Size: ${fileSizeFormat(this.state$.fileSize.get())}\n`,
      "\n\n------\n\n",
    ].join("");
    const loudness = this.state$.loudness.get();
    const videoInfo =
      fileInfoDataToMarkdown(this.state$.fileInfo.get()) + (loudness ? `${loudnessToMarkdown(loudness)}\n` : "");
    return fileInfo + videoInfo;
  };

  copy = {
    fileInfo: async () => {
      if (this.state$.detailLoading.get()) {
        await showFailureToast(new Error("File info is still loading."), { title: "Could Not Copy File Info" });
        return;
      }
      await Clipboard.copy(this.getFileInfoMarkdown());
      await showHUD("File Info Copied!");
    },
    filePath: () => {
      const filePath = this.state$.selectedFilePath.get();
      if (filePath) {
        Clipboard.copy(filePath);
        showHUD("File Path Copied!");
      }
    },
  };

  private rotate = async (actionType: ActionType, rotate: "180" | "left" | "right") => {
    const filePath = this.state$.selectedFilePath.get();
    if (filePath) {
      let totalDuration = 0; // total video duration
      try {
        this.state$.batch(() => {
          this.state$.process.set(0);
          this.state$.processing.set(true);
          this.state$.latestAction?.set(actionType);
        });

        //const filename = path.basename(filePath);
        const baseNameNoExt = path.parse(filePath).name;
        const extName = path.extname(filePath);
        const basePath = path.dirname(filePath);
        let additionalIndex = 0;
        let targetFilePath = path.join(basePath, `${baseNameNoExt}_rotate_${rotate}${extName}`);
        while (fs.existsSync(targetFilePath)) {
          additionalIndex += 1;
          targetFilePath = path.join(basePath, `${baseNameNoExt}_rotate_${rotate}.${additionalIndex}${extName}`);
        }

        let rotateForFFmpeg = "PI";
        switch (rotate) {
          case "180":
            rotateForFFmpeg = "rotate=PI";
            break;
          case "left":
            rotateForFFmpeg = "transpose=0";
            break;
          case "right":
            rotateForFFmpeg = "transpose=1";
            break;
          default:
            break;
        }
        const code = await executeFFmpegCommandAsync({
          args: ["-i", filePath, "-vf", rotateForFFmpeg, targetFilePath],
          onContent: (data) => {
            const match = data.match(/Duration: ([\d:.]+)/);
            if (match && match[1]) {
              totalDuration = getTimeInSeconds(match[1]);
            }

            // Extract current time
            const timeMatch = data.match(/time=([\d:.]+)/);
            if (timeMatch && timeMatch[1] && totalDuration) {
              const currentTime = getTimeInSeconds(timeMatch[1]);
              const percentage = (currentTime / totalDuration) * 100;
              const percentageRounded = Math.round(percentage * 100) / 100;
              this.state$.process.set(percentageRounded);
            }
          },
        });
        if (code !== 0) {
          throw new Error(`FFmpeg exited with code ${code}`);
        }
        this.state$.process.set(100);
        showHUD("Rotate file finished!");
      } catch (e) {
        const error = (e as Error).toString();
        this.state$.error.set(error);
        showHUD("Rotate file error: " + error);
      } finally {
        this.state$.processing.set(false);
      }
    }
  };

  private makeVideoLoop = async (actionType: ActionType) => {
    const filePath = this.state$.selectedFilePath.get();

    if (filePath) {
      let totalDuration = 0; // total video duration
      try {
        this.state$.batch(() => {
          this.state$.process.set(0);
          this.state$.processing.set(true);
          this.state$.latestAction?.set(actionType);
        });

        //const filename = path.basename(filePath);
        const baseNameNoExt = path.parse(filePath).name;

        //const extName = path.extname(filePath);
        const extName = ".mp4";
        const suffix = "_videoloop";
        const basePath = path.dirname(filePath);

        let additionalIndex = 0;
        let targetFilePath = path.join(basePath, `${baseNameNoExt}${suffix}${extName}`);

        // const scaleFilter = `"scale='trunc(ih*dar/2)*2:trunc(ih/2)*2',setsar=1/1,scale=w='if(lte(iw,ih),1080,-2)':h='if(lte(iw,ih),-2,1080)'"`;

        const ffmpegArguments = [
          "-vcodec",
          "libx264",
          "-preset",
          "veryslow",
          "-b:v",
          "4000k",
          "-profile:v",
          "main",
          "-level:v",
          "4.0",
          "-pix_fmt",
          "yuv420p",
          "-vf",
          "scale='trunc(ih*dar/2)*2:trunc(ih/2)*2',setsar=1/1,scale=w='if(lte(iw,ih),1080,-2)':h='if(lte(iw,ih),-2,1080)'",
          "-bsf:v",
          "filter_units=remove_types=6",
          "-fflags",
          "+bitexact",
          "-write_tmcd",
          "0",
          "-an",
          "-color_trc",
          "bt709",
          "-movflags",
          "+faststart",
        ];

        while (fs.existsSync(targetFilePath)) {
          additionalIndex += 1;
          targetFilePath = path.join(basePath, `${baseNameNoExt}${additionalIndex}${extName}`);
        }

        const code = await executeFFmpegCommandAsync({
          args: ["-i", filePath, ...ffmpegArguments, targetFilePath],
          onContent: (data) => {
            const match = data.match(/Duration: ([\d:.]+)/);
            if (match && match[1]) {
              totalDuration = getTimeInSeconds(match[1]);
            }

            // Extract current time
            const timeMatch = data.match(/time=([\d:.]+)/);
            if (timeMatch && timeMatch[1] && totalDuration) {
              const currentTime = getTimeInSeconds(timeMatch[1]);
              const percentage = (currentTime / totalDuration) * 100;
              const percentageRounded = Math.round(percentage * 100) / 100;
              this.state$.process.set(percentageRounded);
            }
          },
        });
        if (code !== 0) {
          throw new Error(`FFmpeg exited with code ${code}`);
        }
        this.state$.process.set(100);
        showHUD("Conversion file finished!");
      } catch (e) {
        const error = (e as Error).toString();
        this.state$.error.set(error);
        showHUD("Conversion file error: " + error);
      } finally {
        this.state$.processing.set(false);
      }
    }
  };

  convert = {
    videoloopmp4: async () => {
      this.makeVideoLoop(ActionType.convertVideoLoop);
    },
  };

  modify = {
    rotate: {
      _180: async () => this.rotate(ActionType.rotate180, "180"),
      left: async () => this.rotate(ActionType.rotate_90, "left"),
      right: async () => this.rotate(ActionType.rotate90, "right"),
    },
  };

  /**
   * Runs one audio job on the selected file with a progress toast (Cancel = toast action).
   * Returns undefined when it failed, was cancelled or ended with a message (shown in the toast).
   */
  private runAudioJob = async <T>(
    title: string,
    job: (context: JobContext) => Promise<T>,
  ): Promise<{ result: T; toast: Toast } | undefined> => {
    if (this.state$.processing.get()) {
      await showFailureToast(new Error("Wait for the running FFmpeg action to finish."), { title: "FFmpeg Is Busy" });
      return undefined;
    }
    const filePath = this.state$.selectedFilePath.get();
    const entry = this.infoCache.get(filePath);
    if (!filePath || !entry?.info.audio) {
      await showFailureToast(new Error("This file has no audio stream."), { title });
      return undefined;
    }
    const abort = new AbortController();
    const toast = await showToast({
      style: Toast.Style.Animated,
      title,
      message: "0%",
      primaryAction: { title: "Cancel", onAction: () => abort.abort() },
    });
    this.state$.processing.set(true);
    try {
      const result = await job({
        filePath,
        entry,
        signal: abort.signal,
        onProgress: (fraction) => {
          toast.message = `${Math.round(fraction * 100)}%`;
        },
      });
      toast.primaryAction = undefined;
      return { result, toast };
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.primaryAction = undefined;
      if (abort.signal.aborted) {
        toast.title = `${title} Cancelled`;
        toast.message = undefined;
      } else {
        toast.message = error instanceof Error ? error.message : String(error);
        if (error instanceof AudioActionError) {
          toast.title = title.replace(/…$/, "");
        }
      }
      return undefined;
    } finally {
      this.state$.processing.set(false);
    }
  };

  /** Cached measurement for this file version, or a new one (stored and shown in the detail panel). */
  private getLoudness = async (
    { filePath, entry, signal }: JobContext,
    onProgress: (fraction: number) => void,
  ): Promise<LoudnessResult> => {
    const key = versionKey(filePath, entry);
    const cached = this.loudnessCache.get(key);
    if (cached) {
      onProgress(1);
      return cached;
    }
    const result = await measureLoudness(filePath, entry.info.audio?.duration ?? 0, { signal, onProgress });
    this.loudnessCache.set(key, result);
    if (this.state$.selectedFilePath.get() === filePath) {
      this.state$.loudness.set(result);
    }
    return result;
  };

  private showWritten = (toast: Toast, title: string, outputPath: string, message: string) => {
    toast.style = Toast.Style.Success;
    toast.title = title;
    toast.message = `${message} → ${path.basename(outputPath)}`;
    toast.primaryAction = { title: "Show in Finder", onAction: () => showInFinder(outputPath) };
  };

  audio = {
    measureLoudness: async () => {
      const done = await this.runAudioJob("Measuring Loudness…", async (context) => {
        // Re-measure on request, in case the file was edited in place with the same size and date
        this.loudnessCache.delete(versionKey(context.filePath, context.entry));
        return this.getLoudness(context, context.onProgress);
      });
      if (done) {
        done.toast.style = Toast.Style.Success;
        done.toast.title = "Loudness Measured";
        done.toast.message = `${formatDb(done.result.integrated, "LUFS")}, ${formatDb(done.result.truePeak, "dBTP")}`;
      }
    },

    normalizeLoudness: async ({
      targetLufs,
      ceilingDb,
      useLimiter,
    }: {
      targetLufs: number;
      ceilingDb: number;
      useLimiter: boolean;
    }) => {
      const done = await this.runAudioJob("Normalizing to LUFS…", async (context) => {
        const measured = await this.getLoudness(context, (f) => context.onProgress(f * 0.3));
        return normalizeLoudness({
          filePath: context.filePath,
          audio: context.entry.info.audio!,
          measured,
          targetLufs,
          ceilingDb,
          useLimiter,
          signal: context.signal,
          onProgress: (f) => context.onProgress(0.3 + f * 0.7),
        });
      });
      if (!done) return false;
      const { outputPath, gainDb, usedLimiter } = done.result;
      const gain = `${gainDb > 0 ? "+" : ""}${gainDb.toFixed(1)} dB`;
      this.showWritten(
        done.toast,
        "Normalized to LUFS",
        outputPath,
        usedLimiter ? `${gain} with limiter` : `${gain}, ${formatDb(targetLufs, "LUFS")}`,
      );
      return true;
    },

    normalizePeak: async ({ targetDb, peakType }: { targetDb: number; peakType: "sample" | "true" }) => {
      const done = await this.runAudioJob("Normalizing to dB…", async (context) => {
        const measured = await this.getLoudness(context, (f) => context.onProgress(f * 0.5));
        return normalizePeak({
          filePath: context.filePath,
          audio: context.entry.info.audio!,
          measured,
          targetDb,
          peakType,
          signal: context.signal,
          onProgress: (f) => context.onProgress(0.5 + f * 0.5),
        });
      });
      if (!done) return false;
      const { outputPath, gainDb } = done.result;
      this.showWritten(
        done.toast,
        "Normalized to dB",
        outputPath,
        `${gainDb > 0 ? "+" : ""}${gainDb.toFixed(1)} dB, peak ${formatDb(targetDb, peakType === "true" ? "dBTP" : "dBFS")}`,
      );
      return true;
    },

    trimSilence: async (options: { thresholdDb: number; where: "both" | "start" | "end"; keepMs: number }) => {
      const done = await this.runAudioJob("Trimming Silence…", (context) =>
        trimSilence({
          filePath: context.filePath,
          audio: context.entry.info.audio!,
          ...options,
          signal: context.signal,
          onProgress: context.onProgress,
        }),
      );
      if (!done) return false;
      const { outputPath, cutStart, cutEnd } = done.result;
      const parts = [
        cutStart > 0 ? `start −${cutStart.toFixed(3)} s` : "",
        cutEnd > 0 ? `end −${cutEnd.toFixed(3)} s` : "",
      ].filter(Boolean);
      this.showWritten(done.toast, "Silence Trimmed", outputPath, parts.join(", "));
      return true;
    },
  };

  config = {
    audioPreview: {
      set: (kind: AudioPreviewKind) => {
        cache.set(CacheKey.audioPreviewKind, kind);
        this.previewImageCache.clear();
        this.state$.batch(() => {
          this.state$.audioPreviewKind.set(kind);
          this.state$.previewImage.set({});
        });
        this.selectFile(this.state$.selectedFilePath.get());
      },
    },
    previewImage: {
      show: () => {
        cache.set(CacheKey.displayPreviewImage, "1");
        this.state$.displayPreviewImage.set(true);
        this.selectFile(this.state$.selectedFilePath.get());
      },
      hide: () => {
        cache.set(CacheKey.displayPreviewImage, "0");
        this.state$.batch(() => {
          this.state$.displayPreviewImage.set(false);
          this.state$.previewImage.set({});
        });
      },
    },
  };
}

export const fileManager = new FileManager();
export const fileState$ = fileManager.state$;
