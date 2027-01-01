import { clockTime, formatBytes } from "./format.js";
import { YtdlpEvent } from "./progress.js";

/** What is being downloaded; decides the stages, the counter wording and the accent color. */
export type DownloadKind = "video" | "audio" | "gallery" | "website" | "transcript" | "thumbnail" | "file";

export type DownloadStatus = "running" | "done" | "failed" | "cancelled";

export type StageKey = "prepare" | "download" | "video" | "audio" | "wait" | "record" | "process" | "done";

export type Stage = { key: StageKey; title: string };

/** Details about the media, from the yt-dlp metadata the form already fetched. */
export type MediaMeta = {
  uploader?: string;
  duration?: number;
  thumbnail?: string;
  source?: string;
  /** A stream that has not started: when it is scheduled to (epoch ms), when the site says. */
  startsAt?: number;
};

/** What a recording does: waits for the stream to start, records it, or finishes it into the file. */
export type LivePhase = "waiting" | "recording" | "finishing";

/**
 * What a job's stop file asks for: `cancel` discards (Stop Download, Discard Recording), `finish` saves a recording
 * (Stop and Save), `pause` ends a video or gallery download and keeps its partial files for a resume (see `pauseJob`).
 */
export type StopMode = "cancel" | "finish" | "pause";
/**
 * What a view's Stop actions ask for. A pause is no stop of the download a view shows: it goes through `pauseJob`,
 * never through a session's stop handler, which would take anything but a finish for a cancel.
 */
export type EndMode = Exclude<StopMode, "pause">;

/**
 * A live recording's progress. A recording has no total and no end, so it has no percentage and no time left: it
 * has the content recorded so far, in seconds of the stream's own clock (a from-start recording fetches hours of
 * it in minutes, so this is not the time it has run), and the stream's bitrate.
 */
export type LiveSnapshot = {
  phase: LivePhase;
  /** It waited for the stream to start (or still does): its steps begin with the wait. */
  wait?: boolean;
  /** Seconds of the stream recorded. */
  seconds?: number;
  /** Bits per second. */
  bitrate?: number;
  /** While it waits: when yt-dlp looks at the page again (epoch ms). Not the stream's scheduled start. */
  nextCheckAt?: number;
};

export type DownloadInit = {
  kind: DownloadKind;
  url: string;
  folder: string;
  title?: string;
  /** Human-readable choice, e.g. "1080p · MP4" or "FLAC". */
  format?: string;
  meta?: MediaMeta;
  /**
   * A live recording: `{ phase: "waiting" }` for a stream that has not started, `{ phase: "recording" }` for one
   * that is live. The session keeps it current from the tool's events.
   */
  live?: LiveSnapshot;
};

/**
 * A background job that waits in the queue (`ahead`: waiting jobs that start before it) or is paused (`blocked`: held
 * because its site refused a download; `interrupted`: a direct file whose connection stayed lost).
 */
export type QueueSnapshot =
  { state: "queued"; ahead: number } | { state: "paused"; reason?: "blocked" | "interrupted" };

export type DownloadSnapshot = DownloadInit & {
  /** Set only by a command's view of a job (see `queueOverlay`), never by a worker. */
  queue?: QueueSnapshot;
  status: DownloadStatus;
  stage: StageKey;
  /** Streams yt-dlp will fetch (2 when video and audio are downloaded separately and merged). */
  streams: number;
  /** 1-based index of the stream downloading now; 0 before the first one starts. */
  streamIndex: number;
  /** Size of each stream once yt-dlp knows it, indexed like `streamIndex - 1`. */
  streamBytes: number[];
  percent?: number;
  downloadedBytes?: number;
  totalBytes?: number;
  speed?: number;
  eta?: number;
  /** Throughput samples in bytes per second, oldest first. */
  speedSamples: number[];
  /** When the first and the latest progress update arrived; bounds the average speed. */
  firstProgressAt?: number;
  lastProgressAt?: number;
  /** Which video of a playlist is downloading now, and how many there are (1-based; unset for a single video). */
  listIndex?: number;
  listTotal?: number;
  /** Bytes of the playlist's videos that are already done. */
  finishedBytes?: number;
  /** Size of the saved file when it was made from the download rather than downloaded (a GIF). */
  convertedBytes?: number;
  /** A clip is being cut: ffmpeg fetches it and reports no progress until it's done. */
  cutting?: boolean;
  /** Files saved so far (gallery-dl), or the videos a playlist saved. */
  items: number;
  /** Cumulative `items`, sampled over time. */
  itemSamples: number[];
  startedAt: number;
  finishedAt?: number;
  filePath?: string;
  /** What a runner without progress output is doing right now, when it says: "Linked file 2 of 4: paper.pdf". */
  detail?: string;
  /** Final headline and detail, mirrored from the toast. */
  resultTitle?: string;
  resultMessage?: string;
};

/** Minimum gap between chart samples, and between re-renders while progress streams in. */
const SAMPLE_INTERVAL_MS = 250;
const RENDER_INTERVAL_MS = 150;
/** Charts get halved in resolution past this many samples, so a long download stays cheap to draw. */
const MAX_SAMPLES = 240;
/**
 * Time constant of the shown speed's moving average. yt-dlp's readings swing
 * wildly from one update to the next; this rides those out while still
 * following a real change within a few seconds.
 */
export const SPEED_SMOOTHING_MS = 5000;

/** Seconds left at `speed`: from the bytes still to fetch when the size is known, else yt-dlp's own estimate. */
function timeLeft(p: { downloadedBytes?: number; totalBytes?: number; eta?: number }, speed?: number) {
  if (p.totalBytes !== undefined && p.downloadedBytes !== undefined && speed !== undefined && speed > 0) {
    return Math.max(0, p.totalBytes - p.downloadedBytes) / speed;
  }
  return p.eta;
}

function pushSample(samples: number[], value: number): number[] {
  const next = [...samples, value];
  if (next.length <= MAX_SAMPLES) return next;
  // Average neighbours instead of dropping them so peaks still show up.
  const halved: number[] = [];
  for (let i = 0; i < next.length; i += 2) {
    halved.push(i + 1 < next.length ? (next[i] + next[i + 1]) / 2 : next[i]);
  }
  return halved;
}

/** The download's size: the converted file's, or what was fetched. */
export function knownTotalBytes(s: DownloadSnapshot): number | undefined {
  return s.convertedBytes ?? fetchedBytes(s);
}

/** Sum of every stream size yt-dlp has announced so far, over all of a playlist's videos. */
export function fetchedBytes(s: DownloadSnapshot): number | undefined {
  const sizes = s.streamBytes.filter((b): b is number => typeof b === "number");
  const finished = s.finishedBytes ?? 0;
  return sizes.length > 0 || finished > 0 ? sizes.reduce((a, b) => a + b, finished) : undefined;
}

/** What a recording has on disk so far: `1:02:03 · 512 MB`. Its size only once the tool has said it. */
export function recordedText(s: DownloadSnapshot): string {
  const size = s.downloadedBytes !== undefined ? ` · ${formatBytes(s.downloadedBytes)}` : "";
  return `${clockTime(s.live?.seconds ?? 0)}${size}`;
}

/** The stages shown in the view's step strip, in order. A recording's are its own, whatever it records. */
export function stagesFor(kind: DownloadKind, streams: number, live?: LiveSnapshot): Stage[] {
  const prepare: Stage = { key: "prepare", title: "Prepare" };
  const done: Stage = { key: "done", title: "Saved" };
  if (live) {
    return [
      prepare,
      ...(live.wait ? [{ key: "wait", title: "Wait" } as const] : []),
      { key: "record", title: "Record" },
      { key: "process", title: "Finish" },
      done,
    ];
  }
  switch (kind) {
    case "video":
      return streams > 1
        ? [
            prepare,
            { key: "video", title: "Video" },
            { key: "audio", title: "Audio" },
            { key: "process", title: "Merge" },
            done,
          ]
        : [prepare, { key: "download", title: "Download" }, { key: "process", title: "Process" }, done];
    case "audio":
      return [prepare, { key: "download", title: "Download" }, { key: "process", title: "Convert" }, done];
    case "website":
      return [prepare, { key: "download", title: "Save Page" }, done];
    case "transcript":
      return [prepare, { key: "download", title: "Extract" }, done];
    default:
      return [prepare, { key: "download", title: "Download" }, done];
  }
}

/**
 * One download, observable by the view. The form owns the child process and
 * feeds this session from its progress callbacks; the view only reads it. That
 * way going back to the form (Esc) keeps the download running, and the toast
 * stays the source of truth for anyone who closed the view.
 */
export class DownloadSession {
  private snapshot: DownloadSnapshot;
  private listeners = new Set<() => void>();
  private stopHandler?: (mode: EndMode) => void;
  private lastSampleAt = 0;
  private smoothedSpeed?: number;
  private lastSpeedAt = 0;
  private renderTimer?: ReturnType<typeof setTimeout>;

  constructor(init: DownloadInit, now = Date.now()) {
    this.snapshot = {
      ...init,
      status: "running",
      stage: "prepare",
      streams: 1,
      streamIndex: 0,
      streamBytes: [],
      speedSamples: [],
      items: 0,
      itemSamples: [],
      startedAt: now,
      ...(init.live ? { live: { ...init.live, wait: init.live.wait || init.live.phase === "waiting" } } : {}),
    };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): DownloadSnapshot => this.snapshot;

  /**
   * The form hands over its abort; the view's Stop action calls it, with the mode: a recording's Stop and Save is
   * `finish`, everything else (Stop Download, Discard Recording, Cancel Waiting) a `cancel`.
   */
  onStop(handler: (mode: EndMode) => void) {
    this.stopHandler = handler;
  }

  stop(mode: EndMode = "cancel") {
    if (this.snapshot.status === "running") this.stopHandler?.(mode);
  }

  get canStop(): boolean {
    return this.snapshot.status === "running" && this.stopHandler !== undefined;
  }

  /** The background job this session shows, once it is queued: a view's Pause, Resume and Start Now act on it. */
  private dir?: string;

  get jobDir(): string | undefined {
    return this.dir;
  }

  /** Name the job's folder; a view showing the session renders again to offer the job's actions. */
  attachJob(dir: string) {
    if (this.dir === dir) return;
    this.dir = dir;
    this.flush();
  }

  /** Feed a parsed yt-dlp event. */
  ytdlp(event: YtdlpEvent, now = Date.now()) {
    const s = this.snapshot;
    if (s.live || event.type === "recording" || event.type === "waiting") {
      this.liveEvent(event, now);
      return;
    }
    switch (event.type) {
      case "formats":
        this.update({ streams: Math.max(1, event.streams) });
        return;
      case "stream-start":
      case "stream-skipped": {
        const streamIndex = s.streamIndex + 1;
        // No 0% for a clip: it would sit there until the cut is finished.
        const percent = event.type === "stream-skipped" ? 100 : s.cutting ? undefined : 0;
        this.update({ streamIndex, stage: this.streamStage(streamIndex), percent }, true);
        return;
      }
      case "sections":
        this.update({ cutting: true });
        return;
      case "item":
        // The next video of a playlist: its streams and steps start over.
        this.update(
          {
            listIndex: event.index,
            listTotal: event.total,
            finishedBytes: knownTotalBytes(s),
            streams: 1,
            streamIndex: 0,
            streamBytes: [],
            stage: "prepare",
            percent: undefined,
            eta: undefined,
            downloadedBytes: undefined,
            totalBytes: undefined,
          },
          true,
        );
        return;
      case "postprocess":
        if (s.stage !== "process") this.update({ stage: "process", percent: undefined, eta: undefined }, true);
        return;
      case "progress": {
        const p = event.progress;
        // Speed and time left are shown smoothed; the chart keeps the raw readings.
        const speed = this.smoothSpeed(p.speed, now);
        const patch: Partial<DownloadSnapshot> = { ...p, speed, eta: timeLeft(p, speed), lastProgressAt: now };
        if (s.firstProgressAt === undefined) patch.firstProgressAt = now;
        // Progress before any Destination line (e.g. single-file extractors) still means downloading.
        if (s.stage === "prepare") patch.stage = this.streamStage(Math.max(1, s.streamIndex));
        if (s.streamIndex === 0) patch.streamIndex = 1;
        if (p.totalBytes !== undefined) {
          const streamBytes = [...s.streamBytes];
          streamBytes[Math.max(1, s.streamIndex) - 1] = p.totalBytes;
          patch.streamBytes = streamBytes;
        }
        if (p.speed !== undefined && now - this.lastSampleAt >= SAMPLE_INTERVAL_MS) {
          this.lastSampleAt = now;
          patch.speedSamples = pushSample(s.speedSamples, p.speed);
        }
        this.update(patch);
        return;
      }
    }
  }

  /**
   * A recording's events. It has no percentage, no time left and no streams to count through: what it shows is
   * the content recorded, its size and its bitrate, which also feeds the throughput chart (in bytes per second,
   * the chart's unit).
   */
  private liveEvent(event: YtdlpEvent, now: number) {
    const s = this.snapshot;
    const live: LiveSnapshot = s.live ?? { phase: "recording" };
    switch (event.type) {
      case "waiting":
        this.update(
          { stage: "wait", live: { ...live, phase: "waiting", wait: true, nextCheckAt: event.startsAt } },
          true,
        );
        return;
      case "stream-start":
      case "stream-skipped":
        // A stream named: the recording has begun, even before its first statistics.
        if (s.stage === "process") return;
        this.update(
          { stage: "record", streamIndex: Math.max(1, s.streamIndex), live: { ...live, phase: "recording" } },
          true,
        );
        return;
      case "recording": {
        const patch: Partial<DownloadSnapshot> = {
          live: {
            ...live,
            // A statistics line that comes as the file is being closed does not take a finish back.
            phase: live.phase === "finishing" ? "finishing" : "recording",
            nextCheckAt: undefined,
            seconds: event.seconds ?? live.seconds,
            bitrate: event.bitrate ?? live.bitrate,
          },
          lastProgressAt: now,
        };
        if (s.stage === "prepare" || s.stage === "wait") patch.stage = "record";
        if (s.streamIndex === 0) patch.streamIndex = 1;
        if (s.firstProgressAt === undefined) patch.firstProgressAt = now;
        if (event.bytes !== undefined) {
          patch.downloadedBytes = event.bytes;
          // As one stream's size, so the history and the view's Size say how much was recorded.
          patch.streamBytes = [event.bytes];
        }
        if (event.bitrate !== undefined && now - this.lastSampleAt >= SAMPLE_INTERVAL_MS) {
          this.lastSampleAt = now;
          patch.speedSamples = pushSample(s.speedSamples, event.bitrate / 8);
        }
        this.update(patch, s.live?.phase !== "recording");
        return;
      }
      case "postprocess":
        if (s.stage !== "process") this.update({ stage: "process", live: { ...live, phase: "finishing" } }, true);
        return;
      case "formats":
        this.update({ streams: Math.max(1, event.streams) });
        return;
      // A recording has no percentage to show, nor a list or a clip.
      default:
        return;
    }
  }

  /** Feed a file counter (gallery-dl). */
  count(items: number, now = Date.now()) {
    const patch: Partial<DownloadSnapshot> = { items, stage: "download" };
    if (now - this.lastSampleAt >= SAMPLE_INTERVAL_MS) {
      this.lastSampleAt = now;
      patch.itemSamples = pushSample(this.snapshot.itemSamples, items);
    }
    this.update(patch);
  }

  /** What the download turned out to be: a direct file that was a web page is saved and shown as one. */
  become(kind: DownloadKind, o: { folder?: string; format?: string } = {}) {
    this.update({ kind, ...(o.folder ? { folder: o.folder } : {}), ...(o.format ? { format: o.format } : {}) }, true);
  }

  /** The name the download is shown under, once the runner knows it (a direct file's name). */
  retitle(title: string) {
    if (this.snapshot.title !== title) this.update({ title }, true);
  }

  /** Mark a runner without progress output (monolith, transcripts, thumbnails) as working; `detail` says on what. */
  working(detail?: string) {
    this.update({ stage: "download", detail }, true);
  }

  /** The saved file was converted from the download: its own size is the one to show. */
  converted(bytes: number) {
    this.update({ convertedBytes: bytes }, true);
  }

  /** `items` and `folder` are for a playlist: how many videos it saved, and the folder they went into. */
  succeed(
    result: { filePath?: string; title?: string; message?: string; items?: number; folder?: string },
    now = Date.now(),
  ) {
    const s = this.snapshot;
    this.update(
      {
        ...(result.items !== undefined ? { items: result.items } : {}),
        ...(result.folder ? { folder: result.folder } : {}),
        status: "done",
        stage: "done",
        percent: 100,
        eta: undefined,
        finishedAt: now,
        filePath: result.filePath,
        resultTitle: result.title,
        resultMessage: result.message,
        // Keep the final count on the chart even when it landed between two samples.
        itemSamples: s.items > 0 && s.itemSamples.at(-1) !== s.items ? [...s.itemSamples, s.items] : s.itemSamples,
      },
      true,
    );
  }

  /** `items` and `folder` are for a discarded recording: the parts it had saved, and their folder. */
  fail(
    result: { title?: string; message?: string; cancelled?: boolean; items?: number; folder?: string },
    now = Date.now(),
  ) {
    this.update(
      {
        ...(result.items !== undefined ? { items: result.items } : {}),
        ...(result.folder ? { folder: result.folder } : {}),
        status: result.cancelled ? "cancelled" : "failed",
        eta: undefined,
        finishedAt: now,
        resultTitle: result.title,
        resultMessage: result.message,
      },
      true,
    );
  }

  /** Take a snapshot written by the worker. Ignored once this session has ended. */
  adopt(snapshot: DownloadSnapshot) {
    if (this.snapshot.status !== "running") return;
    // The command ends the session itself, through `succeed` or `fail` with the final wording:
    // a worker's snapshot that has ended already only brings its progress.
    this.snapshot =
      snapshot.status === "running"
        ? snapshot
        : { ...snapshot, status: "running", finishedAt: undefined, resultTitle: undefined, resultMessage: undefined };
    this.flush();
  }

  /** Fold a speed reading into a time-weighted moving average. A missing reading keeps the last average. */
  private smoothSpeed(raw: number | undefined, now: number): number | undefined {
    if (raw === undefined) return this.smoothedSpeed;
    if (this.smoothedSpeed === undefined) {
      this.smoothedSpeed = raw;
    } else {
      const alpha = 1 - Math.exp(-Math.max(0, now - this.lastSpeedAt) / SPEED_SMOOTHING_MS);
      this.smoothedSpeed += alpha * (raw - this.smoothedSpeed);
    }
    this.lastSpeedAt = now;
    return this.smoothedSpeed;
  }

  private streamStage(streamIndex: number): StageKey {
    const { kind, streams } = this.snapshot;
    if (kind === "video" && streams > 1) return streamIndex <= 1 ? "video" : "audio";
    return "download";
  }

  private update(patch: Partial<DownloadSnapshot>, immediate = false) {
    this.snapshot = { ...this.snapshot, ...patch };
    if (immediate) {
      this.flush();
    } else if (!this.renderTimer) {
      // Progress can arrive dozens of times per second; the view only needs a few frames.
      this.renderTimer = setTimeout(() => this.flush(), RENDER_INTERVAL_MS);
    }
  }

  private flush() {
    if (this.renderTimer) {
      clearTimeout(this.renderTimer);
      this.renderTimer = undefined;
    }
    for (const listener of this.listeners) listener();
  }
}
