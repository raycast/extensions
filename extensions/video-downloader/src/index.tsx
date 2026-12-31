import fs from "node:fs";
import path from "node:path";
import {
  Action,
  ActionPanel,
  BrowserExtension,
  Clipboard,
  Form,
  Icon,
  Keyboard,
  type LaunchProps,
  getPreferenceValues,
  getSelectedText,
  open,
  showHUD,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useCachedState, useForm, usePromise } from "@raycast/utils";
import { execa } from "execa";
import { logger } from "@chrismessina/raycast-logger";
import {
  DownloadOptions,
  getffmpegPath,
  getffprobePath,
  formatLanguage,
  getAudioLanguages,
  getLanguageFormatSelector,
  getFormats,
  getFormatTitles,
  getFormatValue,
  formatKind,
  downloadFailure,
  getytdlPath,
  getYtdlpEnv,
  getCommonArgs,
  ytdlpDumpJson,
  ytdlpFetchPage,
  copyToClipboardAction,
  describeYtdlpError,
  hasPlaylist,
  isLiveStream,
  isPlaylistPage,
  isMac,
  isValidHHMM,
  isValidUrl,
  normalizeVideoUrl,
  parseHHMM,
  sanitizeVideoTitle,
} from "./utils.js";
import { codecName } from "./lib/codec-names.js";
import { keepsSourceCodec, probeVideo, singleFormat, variantSuffix } from "./lib/variant-suffix.js";
import Downloads from "./downloads.js";
import { Video } from "./types.js";
import { MP3_FORMAT_ID } from "./utils.js";
import {
  formatProgressLine,
  isCommandStatus,
  isTerminal,
  reconcile,
  watchStatus,
} from "@chrismessina/raycast-downloader";
import {
  cancelBackgroundDownload,
  createWarningReader,
  readBackgroundDownload,
  readDownloadLogs,
  startBackgroundDownload,
} from "./lib/background-downloads.js";
import {
  createProgressLog,
  isUntracked,
  summarizeItems,
  toastProgressText,
  type Download,
} from "./lib/download-status.js";
import { ChooseVideos } from "./views/choose-videos.js";
import Installer from "./views/installer.js";
import Updater from "./views/updater.js";
import { batchHistory } from "./views/with-toast.js";
import { getYtdlpAgeDays, isYtdlpStale } from "./lib/doctor.js";
import { formatFormatsTable } from "./lib/format-table.js";
import { downloadTarget, loadVideoInfo } from "./lib/embedded-video.js";
import { PATHS_HERE, toIdFileName, toOutputTemplateText } from "./lib/output-name.js";
import {
  defaultSubtitleChoice,
  listSubtitleTracks,
  parseSubtitleChoice,
  subtitleArgs,
  subtitleChoiceValue,
  type SubtitleChoice,
} from "./lib/subtitles.js";
import { UPDATE_LIBRARIES_SHORTCUT } from "./lib/shortcuts.js";
import { givenLink } from "./lib/tool-url.js";
import { downloadSubtitles, savedSubtitleCodes, useSavedSubtitleCodes } from "./subtitles.js";
import { DOWNLOAD_SUBTITLES_TITLE, SubtitleTrackItems, trackItemProps } from "./subtitle-actions.js";
import { downloadPath as downloadFolder } from "./utils.js";

const UPDATE_LIBRARIES_KEYS = isMac ? "⌘⇧U" : "Ctrl+Shift+U";

const {
  autoLoadUrlFromClipboard,
  autoLoadUrlFromSelectedText,
  enableBrowserExtensionSupport,
  fastRemux = true,
} = getPreferenceValues<ExtensionPreferences>();

const log = logger.child("[yt-dlp]");

// One line per format yt-dlp returned, with the fields the dropdown hides, so a
// confusing dropdown can be traced back to the raw data.
function showInFinderToastAction(filePath: string): Toast.ActionOptions {
  return {
    title: isMac ? "Show in Finder" : "Show in Explorer",
    shortcut: { modifiers: ["cmd", "shift"], key: "o" },
    onAction: () => {
      open(path.dirname(filePath));
    },
  };
}

const VIEW_DOWNLOADS_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "d" },
  Windows: { modifiers: ["ctrl", "shift"], key: "d" },
};

// No shortcut: the toast stays on screen in Download History, where the same
// keys show or hide the sidebar. The form's own action has it.
function viewDownloadsToastAction(openDownloads: () => void): Toast.ActionOptions {
  return {
    title: "View Download History",
    onAction: openDownloads,
  };
}

function logFormats(video: Video) {
  log.debug(`${video.formats.length} formats\n${formatFormatsTable(video.formats)}`);
}

export default function DownloadVideo({ launchContext }: LaunchProps<{ launchContext: { url?: unknown } }>) {
  // Download Again in Download History opens this form with its URL.
  const givenUrl = givenLink(launchContext?.url);
  const { push, pop } = useNavigation();
  // Raycast hides the current toast when a view is pushed or popped, and later
  // changes to that toast don't bring it back. Each navigation bumps this count,
  // so a download's toast knows to show itself again on its next update.
  const navigationRef = useRef(0);
  const pushView = (view: ReactNode) => {
    navigationRef.current += 1;
    push(view, () => {
      navigationRef.current += 1;
    });
  };
  // Pushed, not launched, so Esc comes back to this form with its URL and format.
  const openDownloads = () => pushView(<Downloads onNewDownload={pop} />);
  const [error, setError] = useState(0);
  const [warning, setWarning] = useState("");
  // Whether the last video load failed. A ref, because the failure toast's
  // Update Libraries action is created before the render that holds the error.
  const loadFailedRef = useRef(false);

  const ytdlPath = useMemo(() => getytdlPath(), [error]);
  const ffmpegPath = useMemo(() => getffmpegPath(), [error]);
  const ffprobePath = useMemo(() => getffprobePath(), [error]);

  const { handleSubmit, values, itemProps, setValue, setValidationError } = useForm<DownloadOptions>({
    initialValues: {
      url: givenUrl ?? "",
    },
    onSubmit: async (values) => {
      if (!values.format) return;
      // While a new URL loads, the previous video's formats are still on screen,
      // and their IDs (and dubbed tracks) mean something else in the new video.
      if (isLoading || video?.sourceUrl !== values.url) {
        setValidationError("url", "Formats for this URL are still loading");
        return;
      }
      if (isLiveStream(video)) {
        setValidationError("url", "Live streams are not supported");
        return;
      }
      setValidationError("url", undefined);
      const [downloadFormat, recodeFormat] = values.format.split("#");
      const hasWebmAudio = video?.formats.some((f) => f.acodec?.includes("opus") || f.acodec?.includes("vorbis"));
      const canRemux = fastRemux && (recodeFormat !== "webm" || hasWebmAudio);

      // Shown before the probes below, which can take a few seconds.
      const toast = await showToast({
        title: `Downloading ${medium}`,
        style: Toast.Style.Animated,
        message: "Starting in background…",
      });
      // Taken before the start is awaited, so opening Download History while the
      // helper starts still counts as a navigation.
      let shownAtNavigation = navigationRef.current;

      // A video already saved under this one's plain name may be another
      // format of it. Unless it has the picked codec and height, the new file
      // gets its own name rather than yt-dlp skipping the download.
      let variant = "";
      if (video && selectedFormat && subtitleFileBase && medium === "Video" && values.format !== MP3_FORMAT_ID) {
        const plainPath = `${subtitleFileBase}.${recodeFormat}`;
        // A file ffprobe can't read counts as another format ({}).
        const saved = fs.existsSync(plainPath) ? ((await probeVideo(ffprobePath, plainPath)) ?? {}) : undefined;
        let height = Number(/x(\d+)$/.exec(selectedFormat.resolution ?? "")?.[1]) || undefined;
        const fps = selectedFormat.fps ? Math.round(selectedFormat.fps) : undefined;
        const keepsCodec = keepsSourceCodec({
          remux: canRemux,
          single: singleFormat(languageSelector ?? downloadFormat, video.formats),
          target: recodeFormat,
        });
        let codec = keepsCodec ? codecName(selectedFormat.vcodec, selectedFormat.ext) : undefined;
        // A ready-made file yt-dlp lists without codecs (Instagram's H.264
        // MP4) or a height: ffprobe reads them from the start of the download.
        if (saved && keepsCodec && (!codec || !height) && selectedFormat.url) {
          const probed = await probeVideo(ffprobePath, selectedFormat.url, true);
          codec ??= probed?.codec;
          height ??= probed?.height;
        }
        variant = variantSuffix({ codec, height, fps, formatId: selectedFormat.format_id }, saved);
      }
      const outputTemplate = `${fileStem("%(id)s")}${variant}.%(ext)s`;
      const options = [...PATHS_HERE, "-o", outputTemplate];

      // `medium` ("Audio"/"Video") is derived at component scope from the selected
      // format and reused here for the progress toasts below.

      // Only the video whose formats are shown, even from a link into a
      // playlist. Choose Videos… is how a playlist downloads.
      options.push("--no-playlist");

      options.push("--ffmpeg-location", ffmpegPath);

      if (values.format === MP3_FORMAT_ID) {
        if (languageSelector) options.push("--format", languageSelector);
        options.push("--extract-audio");
        options.push("--audio-format", "mp3");
        options.push("--audio-quality", "0");
      } else {
        options.push("--format", languageSelector ?? downloadFormat);
        options.push(canRemux ? "--remux-video" : "--recode-video", recodeFormat);
      }

      // A saved language is kept; Download Subtitles is how it is replaced.
      // --no-overwrites alone isn't enough, since converting to .srt ignores it.
      // A renamed download's subtitles sit beside it, under its own name.
      const savedHere =
        variant && subtitleFileBase
          ? savedSubtitleCodes(subtitleFileBase + variant.replaceAll("%%", "%"))
          : savedSubtitles;
      const alreadySaved = subtitleChoice && savedHere.includes(subtitleChoice.code);
      if (saveSubtitles && subtitleChoice && !alreadySaved) {
        options.push(...subtitleArgs(subtitleChoice), "--no-overwrites");
      }

      const reshowAfterNavigation = () => {
        if (shownAtNavigation === navigationRef.current) return;
        shownAtNavigation = navigationRef.current;
        void toast.show();
      };

      const target = downloadTarget(video, normalizeVideoUrl(values.url));
      const downloadOptions = [...getCommonArgs(), ...options];
      log.log("Download started", { args: [...downloadOptions, ...target] });

      const started = await startBackgroundDownload({
        url: values.url,
        title: video?.title ?? "video",
        medium,
        ytdlPath,
        options: downloadOptions,
        target,
        folder: downloadFolder,
        outputTemplate,
        videoId: video.id,
      });

      if (!started.ok) {
        reshowAfterNavigation();
        toast.style = Toast.Style.Failure;
        toast.message = started.message;
        if (started.reason === "conflict") {
          toast.title = "Download Already Running";
          toast.primaryAction = viewDownloadsToastAction(openDownloads);
          toast.secondaryAction = copyToClipboardAction("Copy Error", started.message);
        } else {
          toast.title = "Could Not Start Download";
          toast.primaryAction = copyToClipboardAction("Copy Logs", started.message, "Copied Logs to Clipboard");
        }
        return;
      }

      const downloadId = started.id;
      const readWarning = createWarningReader();
      const progressLog = createProgressLog();
      let settled = false;
      let canceling = false;
      let cancelFailed = false;

      const showProgress = (status: Download) => {
        reshowAfterNavigation();
        if (canceling) {
          toast.title = `Canceling ${medium}`;
          toast.message = "Stopping…";
          return;
        }
        const title = status.state === "finalizing" ? `Packaging ${medium}` : `Downloading ${medium}`;
        const progress = toastProgressText(status);
        const message = cancelFailed ? `Could not cancel · ${progress}` : progress;
        // Each assignment sends an update to Raycast, and most heartbeats change nothing.
        if (toast.title !== title) toast.title = title;
        if (toast.message !== message) toast.message = message;
      };

      toast.primaryAction = {
        title: "Cancel Download",
        shortcut: { macOS: { modifiers: ["cmd"], key: "." }, Windows: { modifiers: ["ctrl"], key: "." } },
        onAction: async () => {
          if (canceling || settled) return;
          canceling = true;
          cancelFailed = false;
          toast.title = `Canceling ${medium}`;
          toast.message = "Stopping…";
          const stopped = await cancelBackgroundDownload(downloadId);
          canceling = false;
          if (stopped || settled) return;
          cancelFailed = true;
          const current = readBackgroundDownload(downloadId);
          if (current) showProgress(current);
        },
      };
      toast.secondaryAction = viewDownloadsToastAction(openDownloads);

      const settleFromStatus = (status: Download) => {
        if (settled) return;
        settled = true;
        reshowAfterNavigation();

        const { downloaded, skipped, allSkipped } = summarizeItems(status);
        log.log("Download finished", {
          state: status.state,
          filePath: status.outputPath,
          realDownloads: downloaded,
          skippedDownloads: skipped,
        });

        if (status.state === "cancelled") {
          // When the process could not be identified, nothing was stopped: the
          // package only stops tracking it, and its message says so.
          const untracked = isUntracked(status);
          // A cancel the user asked for is the outcome they wanted, so it isn't red.
          toast.style = untracked ? Toast.Style.Failure : Toast.Style.Success;
          toast.title = untracked ? "Could Not Cancel Download" : "Download Canceled";
          toast.message = untracked ? status.error?.message : video?.title;
          toast.primaryAction = untracked ? viewDownloadsToastAction(openDownloads) : undefined;
          toast.secondaryAction =
            untracked && status.error ? copyToClipboardAction("Copy Error", status.error.message) : undefined;
          return;
        }

        if (status.state === "completed") {
          const filePath = status.outputPath ?? "";

          toast.title = allSkipped ? `${medium} Already Downloaded` : `${medium} Downloaded`;
          toast.style = Toast.Style.Success;
          toast.message =
            skipped > 0 && downloaded > 0
              ? `${downloaded} downloaded, ${skipped} already in your download folder`
              : video?.title;
          toast.primaryAction = undefined;
          toast.secondaryAction = viewDownloadsToastAction(openDownloads);

          if (filePath) {
            toast.primaryAction = showInFinderToastAction(filePath);
            toast.secondaryAction = {
              title: "Copy to Clipboard",
              shortcut: { modifiers: ["cmd", "shift"], key: "c" },
              onAction: () => {
                Clipboard.copy({ file: filePath });
                showHUD("Copied to Clipboard");
              },
            };
          }
          return;
        }

        const message = status.error?.message ?? "The download stopped unexpectedly.";
        const logs = readDownloadLogs(status) || message;
        const copyLogs = copyToClipboardAction("Copy Logs", logs.trim(), "Copied Logs to Clipboard");
        toast.style = Toast.Style.Failure;

        const failure = downloadFailure(logs, message, status.error?.code);
        toast.title = failure.title;
        toast.message = failure.message;
        if (failure.needsUpdate) {
          toast.primaryAction = updateLibrariesToastAction();
          toast.secondaryAction = copyLogs;
          return;
        }
        toast.primaryAction = copyLogs;
        // If a file landed on disk before the failure (e.g. a non-fatal
        // postprocessor error), still let the user find it.
        if (status.outputPath) {
          toast.secondaryAction = showInFinderToastAction(status.outputPath);
        } else {
          // "Bad guest token" and similar extractor failures are often resolved
          // by a newer yt-dlp, so offer a one-key jump to the update view.
          toast.secondaryAction = updateLibrariesToastAction();
        }
      };

      watchStatus(downloadId, {
        onChange: (status) => {
          if (!isCommandStatus(status)) return;
          const step = progressLog(status);
          if (step.state) log.log("Download state", { state: step.state, progress: toastProgressText(status) });
          if (step.progress) log.debug(`Download progress ${step.progress}`, { line: formatProgressLine(status) });
          const latestWarning = readWarning(status);
          if (latestWarning) setWarning(latestWarning);
          if (!isTerminal(status.state)) showProgress(status);
        },
        onSettled: (status) => {
          if (isCommandStatus(status)) settleFromStatus(status);
        },
        // The helper is gone and never said how it ended. The package records
        // that as a failure, unless a newer attempt already took over the id.
        onAbandoned: (status) => {
          if (!isCommandStatus(status)) return;
          let reconciled: Download = status;
          try {
            const result = reconcile(status);
            if (isCommandStatus(result)) reconciled = result;
          } catch (reconcileError) {
            log.warn("Couldn't reconcile an abandoned download", reconcileError);
          }
          settleFromStatus(
            isTerminal(reconciled.state) ? reconciled : { ...status, state: "failed", error: undefined },
          );
        },
        onMissing: () => {
          if (settled) return;
          settled = true;
          reshowAfterNavigation();
          toast.style = Toast.Style.Failure;
          toast.title = "Download No Longer in History";
          toast.message = "Its entry was removed from Download History.";
          toast.primaryAction = viewDownloadsToastAction(openDownloads);
          toast.secondaryAction = copyToClipboardAction("Copy Error", "Its entry was removed from Download History.");
        },
      });
    },
    validation: {
      url: (value) => {
        if (!value) {
          return "URL is required";
        }
        if (!isValidUrl(value)) {
          return "Invalid URL";
        }
      },
      startTime: (value) => {
        if (value) {
          if (!isValidHHMM(value)) {
            return "Invalid time format";
          }
        }
      },
      endTime: (value) => {
        if (value) {
          if (!isValidHHMM(value)) {
            return "Invalid time format";
          }
          if (video && parseHHMM(value) > video?.duration) {
            return "End time is greater than video duration";
          }
        }
      },
    },
  });

  // A playlist's own page has no single video to look up, so it isn't loaded,
  // and what an earlier URL loaded doesn't count.
  const playlistPage = isPlaylistPage(values.url);
  const {
    data: loadedVideo,
    isLoading,
    error: loadError,
    revalidate,
  } = usePromise(
    async (url: string) => {
      if (!url) return;
      if (!isValidUrl(url)) return;
      // Try Again and Update Libraries call this directly.
      if (isPlaylistPage(url)) return;

      const data = await loadVideoInfo(normalizeVideoUrl(url), {
        dumpJson: ytdlpDumpJson(ytdlPath, { log: (message, ...data) => log.log(message, ...data) }),
        fetchHtml: ytdlpFetchPage(ytdlPath, { log: (message, ...data) => log.log(message, ...data) }),
      });
      if (data.mediaUrl) log.log("Using the stream embedded in the page", { mediaUrl: data.mediaUrl });
      logFormats(data);

      return { ...data, title: sanitizeVideoTitle(data.title), sourceUrl: url };
    },
    [values.url],
    {
      execute: !playlistPage,
      onData() {
        loadFailedRef.current = false;
      },
      onError(error) {
        loadFailedRef.current = true;
        const friendly = describeYtdlpError(error);
        // "Try Again" is the primary action only when retrying could help
        // (transient/rate-limit failures); for an unsupported or unavailable
        // URL it would be misleading, so Copy Logs leads instead. Copy Logs
        // always copies the full raw error for debugging, not the summary.
        const copyLogs = copyToClipboardAction("Copy Logs", error.message, "Copied Logs to Clipboard");
        if (friendly.needsUpdate) {
          showToast({
            style: Toast.Style.Failure,
            title: friendly.title,
            message: friendly.message,
            primaryAction: updateLibrariesToastAction(),
            secondaryAction: copyLogs,
          });
          return;
        }
        showToast({
          style: Toast.Style.Failure,
          title: friendly.title,
          message: friendly.message,
          primaryAction: friendly.retryable
            ? {
                title: "Try Again",
                shortcut: Keyboard.Shortcut.Common.Refresh,
                onAction: () => {
                  revalidate();
                },
              }
            : copyLogs,
          secondaryAction: friendly.retryable ? copyLogs : undefined,
        });
      },
    },
  );

  const video = playlistPage ? undefined : loadedVideo;
  const videoError = playlistPage ? undefined : loadError;

  useEffect(() => {
    if (video) {
      if (isLiveStream(video)) {
        setValidationError("url", "Live streams are not supported");
      }
    }
  }, [video]);

  const urlRef = useRef(values.url);
  urlRef.current = values.url;

  useEffect(() => {
    if (givenUrl) return;
    // Reading the browser tabs can be slow, so a link typed meanwhile is kept.
    const fillUrl = (url: string) => {
      if (!urlRef.current) setValue("url", url);
    };
    (async () => {
      if (autoLoadUrlFromClipboard) {
        const clipboardText = (await Clipboard.readText())?.trim();
        if (clipboardText && isValidUrl(clipboardText)) {
          fillUrl(clipboardText);
          return;
        }
      }

      if (autoLoadUrlFromSelectedText) {
        try {
          const selectedText = (await getSelectedText()).trim();
          if (selectedText && isValidUrl(selectedText)) {
            fillUrl(selectedText);
            return;
          }
        } catch {
          // Suppress the error if Raycast didn't find any selected text
        }
      }

      if (enableBrowserExtensionSupport) {
        try {
          const tabUrl = (await BrowserExtension.getTabs()).find((tab) => tab.active)?.url;
          if (tabUrl && isValidUrl(tabUrl)) fillUrl(tabUrl);
        } catch {
          // Suppress the error if Raycast didn't find browser extension
        }
      }
    })();
  }, []);

  const missingExecutable = useMemo(() => {
    if (!fs.existsSync(ytdlPath)) {
      return "yt-dlp";
    }
    if (!fs.existsSync(ffmpegPath)) {
      return "ffmpeg";
    }
    if (!fs.existsSync(ffprobePath)) {
      return "ffprobe";
    }
    return null;
  }, [error]);

  const formats = useMemo(() => getFormats(video), [video]);

  // "Audio" when the selected format is audio-only (MP3 via --extract-audio, or a
  // raw audio stream like M4A/Opus — every "Audio Only" entry has vcodec "none"),
  // else "Video". Drives both the submit button label and the progress toasts, so
  // the whole flow agrees on what's being downloaded. MP3_FORMAT_ID is a hardcoded
  // value with no backing Format in the list, so it's checked explicitly.
  const selectedFormat = useMemo(
    () =>
      Object.values(formats)
        .flat()
        .find((format) => getFormatValue(format, video?.formats ?? []) === values.format),
    [formats, video, values.format],
  );
  const audioLanguages = useMemo(() => getAudioLanguages(video), [video]);
  // Only the languages the selected format can be downloaded in. A format with
  // its own fixed soundtrack offers none, so the dropdown hides rather than
  // naming a language the download would ignore.
  const languageOptions =
    audioLanguages && selectedFormat && video
      ? audioLanguages.options.filter(
          (option) =>
            option.code === audioLanguages.original || getLanguageFormatSelector(selectedFormat, video, option.code),
        )
      : [];
  // A choice belongs to the URL it was made for, so a new video starts on its
  // original language, as does a reload that no longer offers the choice.
  const [languageChoice, setLanguageChoice] = useState<{ url: string; code: string }>();
  const audioLanguage =
    languageChoice?.url === video?.sourceUrl && languageOptions.some((option) => option.code === languageChoice?.code)
      ? languageChoice?.code
      : audioLanguages?.original;
  // Applied for the original too, so the download never rests on yt-dlp's own
  // track ranking; only a dub changes the file name.
  const languageSelector =
    audioLanguages && audioLanguage && selectedFormat && video
      ? getLanguageFormatSelector(selectedFormat, video, audioLanguage)
      : undefined;
  const dubLanguage = languageSelector && audioLanguage !== audioLanguages?.original ? audioLanguage : undefined;

  // Subtitles: a track to download on its own (Download Subtitles) or to save
  // beside each download (the Subtitles checkbox). A choice belongs to its URL,
  // like the audio language.
  const subtitleTracks = useMemo(() => (video ? listSubtitleTracks(video) : undefined), [video]);
  const hasSubtitles = Boolean(subtitleTracks && (subtitleTracks.written.length || subtitleTracks.auto.length));
  const [saveSubtitles, setSaveSubtitles] = useCachedState("save-subtitles", false);
  const [subtitlePick, setSubtitlePick] = useState<{ url: string; value: string }>();
  const subtitleChoice: SubtitleChoice | undefined = (() => {
    if (!subtitleTracks || !video) return undefined;
    const picked = subtitlePick?.url === video.sourceUrl ? parseSubtitleChoice(subtitlePick.value) : undefined;
    const offered = (choice?: SubtitleChoice) =>
      choice && subtitleTracks[choice.kind].some((track) => track.code === choice.code) ? choice : undefined;
    return offered(picked) ?? defaultSubtitleChoice(subtitleTracks, Intl.DateTimeFormat().resolvedOptions().locale);
  })();
  // The name a video download of this URL gets, so the file sits beside it.
  // The stem is template text, so its escaped "%%" becomes a plain "%".
  const subtitleFileBase =
    video && path.join(downloadFolder, fileStem(toIdFileName(video.id).replaceAll("%", "%%")).replaceAll("%%", "%"));
  const savedSubtitles = useSavedSubtitleCodes(hasSubtitles ? subtitleFileBase : undefined);
  const downloadSubtitlesNow = (choice: SubtitleChoice) => {
    if (!video || !subtitleFileBase) return;
    void downloadSubtitles({ video, url: values.url, choice, name: video.title, base: subtitleFileBase });
  };

  // A downloaded file's name, as yt-dlp template text. A dubbed download gets
  // its own name; otherwise yt-dlp would find the original-language file
  // already on disk and skip the download.
  function fileStem(id: string) {
    const dubSuffix = dubLanguage ? ` [${toOutputTemplateText(formatLanguage(dubLanguage))}]` : "";
    return `${toOutputTemplateText(video?.title || "video")} (${id})${dubSuffix}`;
  }

  const medium =
    values.format === MP3_FORMAT_ID || (selectedFormat && formatKind(selectedFormat) === "audio") ? "Audio" : "Video";

  // Classify the load error once so the placeholder, the Title row, and the
  // Try Again action all agree on whether a retry would help.
  const friendlyError = videoError ? describeYtdlpError(videoError) : null;

  const { data: ytdlpVersion, revalidate: revalidateYtdlpVersion } = usePromise(
    async (executable: string) => {
      const { stdout } = await execa(executable, ["--version"], { env: getYtdlpEnv(executable) });
      return stdout.trim();
    },
    [ytdlPath],
    {
      execute: !missingExecutable,
      // A failed version check is not worth a toast; the setup checks report it.
      onError: (versionError) => log.warn("Couldn't read the yt-dlp version", versionError),
    },
  );
  const ytdlpAgeDays = ytdlpVersion ? getYtdlpAgeDays(ytdlpVersion) : undefined;
  const ytdlpIsStale = isYtdlpStale(ytdlpAgeDays);

  function showUpdater() {
    pushView(<Updater onUpgrade={onUpgrade} />);
  }
  function onUpgrade() {
    revalidateYtdlpVersion();
    if (loadFailedRef.current) revalidate();
  }
  function updateLibrariesToastAction(): Toast.ActionOptions {
    return { title: "Update Libraries", shortcut: UPDATE_LIBRARIES_SHORTCUT, onAction: showUpdater };
  }

  // Friendlier, state-aware placeholder for the Title row. Em dash means "no URL
  // queried yet". On a retryable error, nudge toward Try Again; otherwise show
  // the reason (e.g. "Unsupported Site") since retrying won't help.
  const titlePlaceholder =
    video?.title ??
    (playlistPage
      ? "This link is a playlist"
      : friendlyError
        ? friendlyError.needsUpdate
          ? `yt-dlp needs an update — press ${UPDATE_LIBRARIES_KEYS}`
          : friendlyError.retryable
            ? "Couldn't load — press ⌘R to try again"
            : friendlyError.title
        : "—");
  // When updating is the fix, Update Libraries takes Enter. A merely old yt-dlp
  // may still work, so it only moves up beside Download.
  const updateLeads = Boolean(friendlyError?.needsUpdate);
  const promoteUpdate = updateLeads || ytdlpIsStale;
  const updateLibrariesAction = (
    <Action icon={Icon.Hammer} title="Update Libraries" shortcut={UPDATE_LIBRARIES_SHORTCUT} onAction={showUpdater} />
  );

  const offerChooser = isValidUrl(values.url) && (playlistPage || hasPlaylist(values.url));
  // After a lookup that failed but may work again, Try Again keeps Return.
  const chooserAfterRetry = Boolean(friendlyError?.retryable) && !(video && video.sourceUrl === values.url);
  const chooseVideos = () =>
    pushView(
      <ChooseVideos
        loading={{ links: [values.url] }}
        onStarted={(batchId, toast) => pushView(batchHistory(batchId, toast, pop))}
      />,
    );

  const chooseVideosAction = <Action icon={Icon.CheckList} title="Choose Videos…" onAction={chooseVideos} />;

  if (missingExecutable) {
    return <Installer executable={missingExecutable} onRefresh={() => setError(error + 1)} />;
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            {/* While formats load, Enter lands on this placeholder and does nothing,
                so it can't restart the fetch or open another view. It comes first
                because a previous load's error can still be showing. */}
            {isLoading && <Action icon={Icon.CircleProgress} title="Loading Formats…" onAction={() => {}} />}
            {updateLeads && updateLibrariesAction}
            {video && !isLoading && video.sourceUrl === values.url && (
              <Action.SubmitForm
                icon={Icon.Download}
                title={`Download ${medium}`}
                onSubmit={(values) => {
                  setWarning("");
                  handleSubmit({ ...values, copyToClipboard: false } as DownloadOptions);
                }}
              />
            )}
            {/* Right after Download Video; on a playlist's own page, nothing comes before it. */}
            {offerChooser && !chooserAfterRetry && chooseVideosAction}
            {promoteUpdate && !updateLeads && updateLibrariesAction}
            {video && !isLoading && video.sourceUrl === values.url && hasSubtitles && subtitleTracks && (
              <ActionPanel.Submenu title={DOWNLOAD_SUBTITLES_TITLE} icon={Icon.Text}>
                <SubtitleTrackItems tracks={subtitleTracks} saved={savedSubtitles} onPick={downloadSubtitlesNow} />
              </ActionPanel.Submenu>
            )}
            {/* Only offer Try Again when revalidating could actually help: a
                retryable fetch error, or a valid URL that hasn't loaded yet.
                Invalid URLs (no-op re-query) and non-retryable errors like
                "Unsupported Site" are excluded. */}
            {((friendlyError?.retryable ?? false) ||
              (!video && !isLoading && !videoError && !playlistPage && isValidUrl(values.url))) && (
              <Action
                icon={Icon.ArrowClockwise}
                title="Try Again"
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => revalidate()}
              />
            )}
            {offerChooser && chooserAfterRetry && chooseVideosAction}
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              icon={Icon.List}
              title="View Download History"
              shortcut={VIEW_DOWNLOADS_SHORTCUT}
              onAction={openDownloads}
            />
            {!promoteUpdate && updateLibrariesAction}
          </ActionPanel.Section>
        </ActionPanel>
      }
      searchBarAccessory={
        <Form.LinkAccessory
          text="Supported Sites"
          target="https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md"
        />
      }
    >
      <Form.Description title="Title" text={titlePlaceholder} />
      <Form.TextField
        {...itemProps.url}
        // A URL never has spaces at either end; a copied one often does.
        onChange={(value) => itemProps.url.onChange?.(value.trim())}
        autoFocus
        title="URL"
        placeholder="https://www.youtube.com/watch?v=ykaj0pS4A1A"
      />
      {warning && <Form.Description text={warning} />}
      {ytdlpIsStale && (
        <Form.Description
          title="yt-dlp"
          text={`Version ${ytdlpVersion} is ${ytdlpAgeDays} days old, and sites like YouTube often break older versions. Press ${UPDATE_LIBRARIES_KEYS} to update.`}
        />
      )}
      {video && (
        <Form.Dropdown {...itemProps.format} title="Format">
          {Object.entries(formats).map(([category, formats]) => {
            const titles = getFormatTitles(formats);
            return (
              <Form.Dropdown.Section title={category} key={category}>
                {formats.map((format, i) => (
                  <Form.Dropdown.Item
                    key={format.format_id}
                    value={getFormatValue(format, video.formats)}
                    title={titles[i]}
                  />
                ))}
              </Form.Dropdown.Section>
            );
          })}
        </Form.Dropdown>
      )}
      {video && languageOptions.length > 1 && (
        <Form.Dropdown
          id="audioLanguage"
          title="Audio Language"
          value={audioLanguage}
          onChange={(code) => setLanguageChoice({ url: video.sourceUrl, code })}
        >
          {languageOptions.map((option) => (
            <Form.Dropdown.Item key={option.code} value={option.code} title={option.name} />
          ))}
        </Form.Dropdown>
      )}
      {video && hasSubtitles && subtitleTracks && (
        <Form.Checkbox
          id="saveSubtitles"
          title="Subtitles"
          label="Save subtitles as an .srt file"
          value={saveSubtitles}
          onChange={setSaveSubtitles}
        />
      )}
      {video && hasSubtitles && subtitleTracks && saveSubtitles && subtitleChoice && (
        <Form.Dropdown
          id="subtitleLanguage"
          title="Subtitle Language"
          value={subtitleChoiceValue(subtitleChoice)}
          onChange={(value) => setSubtitlePick({ url: video.sourceUrl, value })}
        >
          {subtitleTracks.written.length > 0 && (
            <Form.Dropdown.Section title="Subtitles">
              {subtitleTracks.written.map((track) => (
                <Form.Dropdown.Item
                  key={track.code}
                  value={subtitleChoiceValue(track)}
                  {...trackItemProps(track, savedSubtitles)}
                />
              ))}
            </Form.Dropdown.Section>
          )}
          {subtitleTracks.auto.length > 0 && (
            <Form.Dropdown.Section title="Auto-Generated">
              {subtitleTracks.auto.map((track) => (
                <Form.Dropdown.Item
                  key={`auto:${track.code}`}
                  value={subtitleChoiceValue(track)}
                  {...trackItemProps(track, savedSubtitles)}
                />
              ))}
            </Form.Dropdown.Section>
          )}
        </Form.Dropdown>
      )}
    </Form>
  );
}
