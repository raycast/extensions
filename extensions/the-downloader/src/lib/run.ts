import { spawn, ChildProcess } from "node:child_process";
import type { Writable } from "node:stream";
import { StringDecoder } from "node:string_decoder";
import { SITE_BLOCK_MESSAGE, isSiteBlock } from "./site-block.js";

/**
 * Default watchdog idle window. Real downloads emit progress lines well within
 * two minutes even on slow networks; a longer gap usually means the child is
 * wedged on auth or a network stall. Production call sites override this via
 * the `networkIdleTimeoutSec` user preference; tests and direct callers may
 * accept the default.
 */
export const DEFAULT_IDLE_MS = 120_000;

/**
 * Most characters kept of each output stream. Callers read the tail (yt-dlp's
 * final file path, a tool's error), and progress output from a long download
 * would otherwise pile up in memory for nothing.
 */
export const MAX_RETAINED_OUTPUT = 1_000_000;

/** Keep the last `MAX_RETAINED_OUTPUT` characters of `text`. */
const tail = (text: string) => (text.length > MAX_RETAINED_OUTPUT ? text.slice(-MAX_RETAINED_OUTPUT) : text);

/** Grace period after SIGTERM before escalating to SIGKILL, so a child that ignores SIGTERM still exits and `close` still fires. */
export const KILL_GRACE_MS = 4_000;

/** The steps an idle window is counted in (see `waitQuiet`). */
const IDLE_STEP_MS = 5_000;

/** The longest delay a timer takes (2^31-1 ms, about 24.8 days); a longer one fires immediately. */
export const MAX_TIMER_MS = 2_147_483_647;

/**
 * The line of a tool's output that says why it failed: yt-dlp's last
 * `ERROR:` line, or else the last few lines. Warnings printed before it
 * (yt-dlp prints many) are never the reason.
 */
function failureLine(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const errors = lines.filter((line) => /^ERROR:/i.test(line));
  return errors.at(-1) ?? lines.slice(-3).join("\n");
}

/** yt-dlp's words for a social post without a video (X, Bluesky, Tumblr). The post can still have images. */
const NO_VIDEO_IN_POST = /No video could be found in this (?:tweet|post)/i;

/**
 * True when the tool failed because the link has nothing it can download (no
 * extractor for the site, or a page without a video) rather than a network,
 * sign-in or tool failure. Only the failure line counts: the same words in an
 * earlier warning don't. The form probes links with yt-dlp, so it knows this
 * before a download starts. `videoSite`: the link is on a site of the video
 * list (`detectSource`), where less counts as proof.
 */
export function isNoMediaError(text: string, videoSite = false): boolean {
  const line = failureLine(text);
  if (NO_VIDEO_IN_POST.test(line)) return true;
  // On a site known for its videos, "No video formats found" is this video
  // failing to load (a region block, a site change yt-dlp hasn't caught up
  // with), not a page without one: the download is still worth trying.
  if (videoSite && /No video formats found/i.test(line)) return false;
  return /Unsupported URL|No video formats found|There's no video in this|No media found/i.test(line);
}

/** What a failure says when the tool finds nothing to download at the link (the form, the download view, the chat). */
export const NO_MEDIA_MESSAGE = "No video, audio or images at this link that can be downloaded.";

/** What a failure says when yt-dlp finds no video in a social post: it says nothing about the post's images. */
export const NO_VIDEO_IN_POST_MESSAGE = "There's no video in this post. If it has images, download it as Image.";

/** What a failure says when a video site's video has no formats to offer (see `isNoMediaError`'s `videoSite`). */
export const NO_FORMATS_MESSAGE =
  "yt-dlp found no formats for this video. It may be blocked where you are, or the site changed and yt-dlp needs an update (Update Libraries).";

/** What a failure says when the site's streams are encrypted (yt-dlp's "This format is DRM protected"). */
export const DRM_MESSAGE = "This video is DRM-protected by the site, so it can't be downloaded.";

/**
 * What takes the place of yt-dlp's `Use --cookies, --cookies-from-browser…` advice. Also shown when the login was
 * used and wasn't enough: then the browser isn't signed in to the site.
 */
export const LOGIN_HINT =
  "This needs your login: sign in to the site in your browser, and choose that browser under Cookies from Browser in the extension's preferences.";

/**
 * The same where no login is ever used: the Raycast AI tools read a video
 * without the browser's cookies, since the AI may have picked the link itself.
 */
export const AI_LOGIN_HINT =
  "Raycast AI reads a video without your login, so it can't open this one. Chat About Link and Download can: sign in to the site in your browser, and choose that browser under Cookies from Browser in the extension's preferences.";

/**
 * True when the tool failed because the site wants a login (yt-dlp's `Use --cookies…` advice).
 * A bot check carries the same advice and is no login problem (see `SITE_BLOCK_MESSAGE`).
 */
export function needsLogin(text: string): boolean {
  const line = failureLine(text);
  return (
    /\bUse --cookies\b|\b(?:login|authentication) required\b|redirect to login/i.test(line) &&
    !isSiteBlock(text) &&
    !cookieIssue(text)
  );
}

/**
 * True when a site kept its video from a guest and someone signed in may get it: it asks for a login, says who may see
 * it, or refuses its page. Not a page of an unknown site (yt-dlp's generic reader), which refuses programs, and not
 * the video file itself, which is refused for other reasons.
 */
export function refusesGuest(text: string): boolean {
  if (isSiteBlock(text) || cookieIssue(text)) return false;
  const line = failureLine(text);
  return (
    needsLogin(text) ||
    /\bmembers[- ]only\b|\bprivate (?:video|account|profile)\b|\b(?:video|account|profile|post) is private\b|\bregistered users\b/i.test(
      line,
    ) ||
    (/Unable to download (?!video data).*HTTP Error 40[13]\b/i.test(line) && !/\[generic\]/.test(line))
  );
}

/** Which login a run of yt-dlp has: from the start, or once the site has refused a guest. Both are browser specs. */
export type LoginChoice = { cookiesFromBrowser?: string; loginIfRefused?: string };

/**
 * `run` as a guest, and once more with the login in `loginIfRefused` when the site keeps this from guests. With
 * `cookiesFromBrowser` it has the login from the start and runs once.
 */
export async function orWithLogin<T>(o: LoginChoice, run: (cookiesFromBrowser?: string) => Promise<T>): Promise<T> {
  try {
    return await run(o.cookiesFromBrowser);
  } catch (error) {
    if (o.cookiesFromBrowser || !o.loginIfRefused || error instanceof AbortError || error instanceof PausedError)
      throw error;
    if (!refusesGuest(error instanceof Error ? error.message : String(error))) throw error;
    return run(o.loginIfRefused);
  }
}

export function cookieIssue(text: string): string | undefined {
  if (isSiteBlock(text) || !/\bcookies?\b|cookies\.sqlite/i.test(text)) return;
  if (/could not copy .*cookie database|database is locked|sharing violation|used by another process/i.test(text)) {
    return "The browser's cookie database may be in use. Quit the browser completely and retry, or change Cookies from Browser in preferences.";
  }
  if (
    /failed to decrypt|could not decrypt|DPAPI|keychain|permission denied|access is denied|operation not permitted/i.test(
      text,
    )
  ) {
    return /DPAPI/i.test(text)
      ? "Windows keeps this browser's cookies from other apps. Sign in to the site in Firefox or a browser built on it (Zen, Floorp, LibreWolf), and choose that one under Cookies from Browser in preferences."
      : "Can't read the browser's cookies. Check permissions or choose another profile under Cookies from Browser in preferences.";
  }
  if (
    /(?:could not find|cannot find|no such file).*?(?:profile|cookies?)|(?:profile|cookie database).*?not found/i.test(
      text,
    )
  ) {
    return "No cookie database found for this profile. Open the browser once and check Cookies from Browser in preferences.";
  }
}

/**
 * The part of a tool's error output worth showing in a toast: yt-dlp's last
 * `ERROR:` line, or else the last few lines — never the pages of warnings that
 * can come before them. The full text stays available to Copy Error.
 * `loginHint` is what a failure for want of a login is told to do about it:
 * the preference by default, which only helps where the caller passes cookies.
 * `videoSite`: the link is on a site known for its videos (see `isNoMediaError`).
 */
export function errorSummary(
  text: string,
  max = 500,
  { loginHint = LOGIN_HINT, videoSite = false }: { loginHint?: string; videoSite?: boolean } = {},
): string {
  if (isSiteBlock(text) && /\bsign in\b|cookies?|login required|authentication required|redirect to login/i.test(text))
    return SITE_BLOCK_MESSAGE;
  const cookies = cookieIssue(text);
  if (cookies) return cookies;
  if (NO_VIDEO_IN_POST.test(failureLine(text))) return NO_VIDEO_IN_POST_MESSAGE;
  if (isNoMediaError(text, videoSite)) return NO_MEDIA_MESSAGE;
  if (isNoMediaError(text)) return NO_FORMATS_MESSAGE;
  // optparse (yt-dlp) and argparse (gallery-dl) on an option they don't know yet.
  const unknown = /(?:no such option|unrecognized arguments?):\s*(--?[\w-]+)/i.exec(text);
  if (unknown) {
    const tool = /^([\w.-]+):\s*error:/m.exec(text)?.[1] ?? "The tool";
    return `${tool} doesn't know ${unknown[1]}: it is older than this extension expects. Update it (Update Libraries), then try again.`;
  }
  // A stream the site encrypts: no other format or setting gets past that, whatever yt-dlp's advice says.
  if (/\bDRM\b/i.test(failureLine(text))) return DRM_MESSAGE;
  // yt-dlp's advice is for its command line; here a login comes from a preference.
  if (needsLogin(text) && !/\bUse --cookies\b/i.test(failureLine(text))) return loginHint;
  const picked = failureLine(text).replace(/\s*Use --cookies\b[\s\S]*$/, ` ${loginHint}`);
  return picked.length > max ? `${picked.slice(0, max)}…` : picked;
}

/**
 * Told a spawned tool's pid, so a caller can record which process to end later. A function it returns is called
 * once that tool has exited: from then on its pid may be given to another process and must not be signalled.
 */
export type OnSpawn = (pid: number) => unknown;

/** Call `onSpawn` for `child`, and what it returned once the child has exited. A listener that fails is ignored. */
export function reportSpawn(child: Pick<ChildProcess, "pid" | "once">, onSpawn: OnSpawn | undefined): void {
  if (!onSpawn || typeof child.pid !== "number") return;
  let exited: unknown;
  try {
    exited = onSpawn(child.pid);
  } catch {
    /* a listener that fails must not take the run down with it */
  }
  if (typeof exited !== "function") return;
  child.once("exit", () => {
    try {
      (exited as () => void)();
    } catch {
      /* as above */
    }
  });
}

export type RunOptions = {
  /** Maximum ms of silence (no stdout/stderr) before the child is killed and the promise rejects. */
  idleMs: number;
  /**
   * Multiplies `idleMs` each time the window restarts — for a phase that is
   * silent by nature (ffmpeg merging or converting a long video).
   */
  idleScale?: () => number;
  /** Environment for the child. Defaults to the parent's `process.env`. */
  env?: NodeJS.ProcessEnv;
  /** What the child reads from its stdin, which is closed otherwise. */
  input?: string;
  /** Working directory for the child. Defaults to the parent's. */
  cwd?: string;
  /** Called per stdout chunk so callers can parse incremental progress. Stdout's tail is also returned on close. */
  onStdoutChunk?: (chunk: string) => void;
  /** Called per complete stdout line (newline-buffered across chunks). Use this when a line could be split across stream chunks — e.g. a tagged filepath that must be matched whole. */
  onStdoutLine?: (line: string) => void;
  /** Called per stderr chunk. Stderr's tail is also returned on close. */
  onStderrChunk?: (chunk: string) => void;
  /** Override the rejection message when the watchdog fires. */
  idleKillMessage?: string;
  /** Aborting the signal kills the child and rejects with an AbortError. Used for cancel buttons and component-unmount cleanup. */
  abortSignal?: AbortSignal;
  /** Called once with the child's pid right after it is spawned (see `OnSpawn`). */
  onSpawn?: OnSpawn;
  /**
   * Aborting the signal asks the tool to finish what it has (a live recording's Stop and Save): `SIGINT` to the
   * child alone on POSIX, which yt-dlp takes as Ctrl+C and answers by closing the file and running its
   * post-processing. Windows has no such signal to send, so there the tree is ended at once. Either way the run
   * settles as the tool's exit does (a code, or the kill), never as an `AbortError`.
   */
  interruptSignal?: AbortSignal;
  /** How long an interrupted tool has to exit or start a post-processing step before it is ended. Default `INTERRUPT_GRACE_MS`. */
  interruptGraceMs?: number;
  /** True while the tool is in a step an interrupt must not cut short (yt-dlp merging a recording's streams). */
  finishing?: () => boolean;
};

/**
 * How long a tool asked to finish (see `RunOptions.interruptSignal`) has before it is ended as a stop ends it.
 * yt-dlp needs a moment to send ffmpeg its `q` and for ffmpeg to close the file; a tool still busy after this
 * ignored the request, and what it left behind is finished from its `.part` instead.
 */
export const INTERRUPT_GRACE_MS = 30_000;

/** Thrown when a child is killed because the caller aborted its signal. Distinct from a watchdog kill — caller-initiated, not the timeout. */
export class AbortError extends Error {
  constructor() {
    super("aborted");
    this.name = "AbortError";
  }
}

/**
 * Thrown by a download whose pause signal fired: its tool was ended as for a stop, but its partial files are left for
 * a resume to go on from. `reason` is set when nobody asked for the pause: `interrupted`, a direct file whose
 * connection stayed lost, which keeps what it downloaded and waits to be resumed.
 */
export class PausedError extends Error {
  constructor(readonly reason?: "interrupted") {
    super("paused");
    this.name = "PausedError";
  }
}

/** The one signal a tool listens to for a stop and a pause: either ends it. */
export function eitherSignal(...signals: (AbortSignal | undefined)[]): AbortSignal | undefined {
  const given = signals.filter((s): s is AbortSignal => s !== undefined);
  return given.length <= 1 ? given[0] : AbortSignal.any(given);
}

/**
 * End `child` together with everything it started. On POSIX that is its
 * process group (negative pid; the child must have been spawned `detached`),
 * so grandchildren — yt-dlp's ffmpeg post-processor, its deno — die with it
 * instead of orphaning. Windows has no process groups: `taskkill /T` ends the
 * whole tree instead (a PyInstaller `yt-dlp.exe` is a launcher whose Python
 * child would otherwise keep running). Falls back to a direct kill when
 * neither works, and for an escalation signal. No signal → SIGTERM.
 */
export function killProcessTree(child: Pick<ChildProcess, "pid" | "kill">, signal?: NodeJS.Signals): void {
  const pid = child.pid;
  const isPosix = process.platform !== "win32";
  if (isPosix && typeof pid === "number") {
    try {
      if (signal) process.kill(-pid, signal);
      else process.kill(-pid);
      return;
    } catch {
      /* group already gone, or not a group leader — fall through to a direct kill */
    }
  }
  if (!isPosix && typeof pid === "number" && !signal) {
    // Don't kill the parent first: its children would be orphaned and out of taskkill's reach.
    try {
      spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true }).on("error", () =>
        child.kill(),
      );
      return;
    } catch {
      /* taskkill unavailable — fall through to a direct kill */
    }
  }
  try {
    if (signal) child.kill(signal);
    else child.kill();
  } catch {
    /* child may already be dead */
  }
}

/** How often a process group is looked at while it is being waited for. */
export const GROUP_POLL_MS = 100;

/**
 * POSIX: whether the process group with this id still has a member. EPERM means a member exists that belongs to
 * someone else; only ESRCH means the group is empty. Never true for an id that cannot name a group of its own (0 and
 * 1 would address the caller's group or every process).
 */
export function processGroupAlive(pgid: number): boolean {
  if (process.platform === "win32" || !Number.isSafeInteger(pgid) || pgid <= 1) return false;
  try {
    process.kill(-pgid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException)?.code === "EPERM";
  }
}

/**
 * POSIX: SIGKILL to the process group, but only while it has a member. Safe after its leader has exited and been
 * reaped: a pid is never given to a new process while a process group with that id still has a member, so a group
 * that was the tool's stays the tool's until it is empty, and an empty one makes the signal fail (ESRCH). Between the
 * group emptying and this call the pid would have to be handed out again, which takes the system's pid counter going
 * round in between.
 */
export function killProcessGroup(pgid: number): void {
  if (!processGroupAlive(pgid)) return;
  try {
    process.kill(-pgid, "SIGKILL");
  } catch {
    /* emptied in between */
  }
}

/** POSIX: resolves true once the process group is empty, false when `ms` passed with a member still in it. */
export async function waitForGroupGone(pgid: number, ms: number): Promise<boolean> {
  const deadline = Date.now() + ms;
  while (processGroupAlive(pgid)) {
    const left = deadline - Date.now();
    if (left <= 0) return false;
    await new Promise((resolve) => setTimeout(resolve, Math.min(GROUP_POLL_MS, left)));
  }
  return true;
}

export type RunResult = {
  code: number | null;
  stdout: string;
  stderr: string;
};

/**
 * Spawn a child process with hang-prevention baked in: stdin is closed so the
 * tool cannot block waiting on an interactive prompt (yt-dlp's 2FA prompt,
 * gallery-dl's password ask, etc.), and an idle watchdog kills the child when
 * neither stream emits anything for `idleMs`. An abort signal cancels the same
 * way.
 *
 * Termination (abort or idle) does NOT settle the promise immediately — it
 * sends SIGTERM, escalates to SIGKILL after a grace period, and waits for the
 * real `close` event before rejecting. That way the promise is only settled
 * once the child has actually exited, so callers (and unmount cleanup) have
 * real evidence the process is gone before they start anything new against the
 * same output. Callers parse stdout/stderr themselves and decide what a
 * non-zero exit means.
 */
export function runWithWatchdog(binary: string, args: string[], options: RunOptions): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    // Reject up front if the signal is already aborted — no point spawning.
    if (options.abortSignal?.aborted) {
      reject(new AbortError());
      return;
    }
    const isPosix = process.platform !== "win32";
    const child = spawn(binary, args, {
      // Typed as closed, which it is but for `input`: the other two are pipes either way.
      stdio: [(options.input === undefined ? "ignore" : "pipe") as "ignore", "pipe", "pipe"],
      // The Python tools (yt-dlp, gallery-dl) write a pipe in Windows'
      // ANSI code page unless told otherwise, dropping the characters it lacks
      // from titles and saved paths; this side reads UTF-8.
      env: { PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8", ...(options.env ?? process.env) },
      cwd: options.cwd,
      // No console window flashing up for every tool run on Windows.
      windowsHide: true,
      // On POSIX, run the child as its own process-group leader so termination
      // can signal the whole group (negative pid) — otherwise killing yt-dlp
      // orphans its ffmpeg grandchild, which keeps re-encoding under launchd.
      // Windows has no POSIX process groups; fall back to a direct child kill.
      detached: isPosix,
    });
    if (options.input !== undefined) {
      const stdin = child.stdin as Writable | null;
      // A tool that ends before it has read everything closes the pipe: its exit tells what happened.
      stdin?.on("error", () => undefined);
      stdin?.end(options.input);
    }
    // No pid means the spawn failed; the `error` event below reports that.
    reportSpawn(child, options.onSpawn);
    let stdout = "";
    let stderr = "";
    let stdoutLineBuffer = "";
    // Decoders, so a character split across two chunks isn't read as two broken halves.
    const stdoutDecoder = new StringDecoder("utf8");
    const stderrDecoder = new StringDecoder("utf8");
    // The window the last timer was set with, for the message when it fires.
    let idleWindowMs = options.idleMs;
    let settled = false;
    let idleTimer: ReturnType<typeof setTimeout> | undefined;
    let killTimer: ReturnType<typeof setTimeout> | undefined;
    // Why we're tearing the child down, if at all. The `close` handler reads
    // this to decide whether to resolve (normal exit, or an interrupted tool
    // that had to be ended) or reject (abort/idle).
    let termination: "abort" | "idle" | "interrupt" | null = null;
    let graceTimer: ReturnType<typeof setTimeout> | undefined;
    // When the SIGKILL of a termination is (or was) due.
    let killAt = 0;

    const cleanup = () => {
      if (idleTimer) clearTimeout(idleTimer);
      if (killTimer) clearTimeout(killTimer);
      if (graceTimer) clearTimeout(graceTimer);
      options.abortSignal?.removeEventListener("abort", onAbort);
      options.interruptSignal?.removeEventListener("abort", onInterrupt);
    };
    const settleResolve = (value: RunResult) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };
    const settleReject = (error: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };

    const killGroup = (signal?: NodeJS.Signals) => killProcessTree(child, signal);

    const beginTermination = (reason: "abort" | "idle" | "interrupt") => {
      if (settled) return;
      // A cancel while an interrupted tool is being ended is still a cancel: the caller then deletes what it left.
      // So is one while the idle watchdog ends a tool that can be interrupted (a recording, whose cancel is Discard
      // Recording); any other run keeps the watchdog's error, as it always did.
      if (
        reason === "abort" &&
        (termination === "interrupt" || (termination === "idle" && options.interruptSignal !== undefined))
      ) {
        termination = "abort";
        return;
      }
      if (termination) return;
      termination = reason;
      if (idleTimer) clearTimeout(idleTimer);
      if (graceTimer) clearTimeout(graceTimer);
      // Escalate to SIGKILL if the child ignores SIGTERM, so `close` is
      // guaranteed to fire and the promise can settle. Set the timer before
      // the first signal so a synchronous close (in tests) can clear it.
      killAt = Date.now() + KILL_GRACE_MS;
      killTimer = setTimeout(() => killGroup("SIGKILL"), KILL_GRACE_MS);
      killGroup();
    };

    const onAbort = () => beginTermination("abort");
    options.abortSignal?.addEventListener("abort", onAbort, { once: true });

    const onInterrupt = () => {
      if (settled || termination || graceTimer) return;
      // Exited, though its output may not have closed yet: its pid may already be someone else's.
      if (child.exitCode !== null || child.signalCode !== null) return;
      if (!isPosix || typeof child.pid !== "number") {
        beginTermination("interrupt");
        return;
      }
      try {
        // The child alone, not its group: ffmpeg must not quit under yt-dlp, which tells it to with `q`.
        process.kill(child.pid, "SIGINT");
      } catch {
        /* already gone: `close` settles the run */
      }
      // Ended after the grace unless it is busy with a step that finishes the recording (the merge), which
      // the idle watchdog still watches.
      graceTimer = setTimeout(() => {
        if (!options.finishing?.()) beginTermination("interrupt");
      }, options.interruptGraceMs ?? INTERRUPT_GRACE_MS);
    };
    if (options.interruptSignal?.aborted) queueMicrotask(onInterrupt);
    else options.interruptSignal?.addEventListener("abort", onInterrupt, { once: true });

    // The window is counted in short steps, each worth its own length however long it took. A computer that sleeps
    // stops the tool and this process alike, and one timer for the whole window would be due the moment it wakes: the
    // tool would be killed before it had a chance to reconnect.
    const waitQuiet = (left: number) => {
      const step = Math.min(left, IDLE_STEP_MS);
      idleTimer = setTimeout(() => {
        if (left > step) waitQuiet(left - step);
        else beginTermination("idle");
      }, step);
    };
    const resetIdle = () => {
      if (settled || termination) return;
      if (idleTimer) clearTimeout(idleTimer);
      idleWindowMs = Math.min(options.idleMs * (options.idleScale?.() ?? 1), MAX_TIMER_MS);
      waitQuiet(idleWindowMs);
    };
    resetIdle();

    child.stdout?.on("data", (data: Buffer) => {
      const text = stdoutDecoder.write(data);
      stdout = tail(stdout + text);
      options.onStdoutChunk?.(text);
      if (options.onStdoutLine) {
        stdoutLineBuffer += text;
        // Treat a bare \r as a line break too: progress-style tools (yt-dlp
        // without --newline, Rich-based CLIs) redraw lines with \r when stdout
        // is a pipe, and Windows tools emit \r\n. Splitting on \n alone would
        // buffer those updates until the process finished.
        const lines = stdoutLineBuffer.split(/\r\n|\r|\n/);
        stdoutLineBuffer = lines.pop() ?? "";
        for (const line of lines) options.onStdoutLine(line);
      }
      // After the lines were handled: a line may change `idleScale` (a post-processing step starting).
      resetIdle();
    });
    child.stderr?.on("data", (data: Buffer) => {
      resetIdle();
      const text = stderrDecoder.write(data);
      stderr = tail(stderr + text);
      options.onStderrChunk?.(text);
    });
    child.on("error", (err) => settleReject(err));
    child.on("close", (code) => {
      // Flush any trailing partial line (a final line with no newline).
      if (options.onStdoutLine && stdoutLineBuffer) {
        options.onStdoutLine(stdoutLineBuffer);
        stdoutLineBuffer = "";
      }
      // `close` only says the tool and whatever held our pipes are gone. A member of its group that holds other pipes
      // (a merge's ffmpeg talks to yt-dlp, not to us) can still be writing the files a caller is about to remove or
      // finish, so a run that ended its tool settles only once the whole group is gone, SIGKILL after the grace.
      const pgid = child.pid;
      if (termination !== null && isPosix && typeof pgid === "number" && processGroupAlive(pgid)) {
        if (killTimer) clearTimeout(killTimer);
        killTimer = undefined;
        void (async () => {
          if (!(await waitForGroupGone(pgid, killAt - Date.now()))) {
            // Safe without the leader: see killProcessGroup.
            killProcessGroup(pgid);
            await waitForGroupGone(pgid, KILL_GRACE_MS);
          }
          settleClosed(code);
        })();
        return;
      }
      settleClosed(code);
    });
    const settleClosed = (code: number | null) => {
      if (termination === "abort") {
        settleReject(new AbortError());
      } else if (termination === "idle") {
        const seconds = Math.round(idleWindowMs / 1000);
        settleReject(
          new Error(
            options.idleKillMessage ??
              `${binary} produced no output for ${seconds}s and was killed. This usually means it is stuck on an auth or network step; retry, or raise the Network: Idle Timeout preference.`,
          ),
        );
      } else {
        settleResolve({ code, stdout, stderr });
      }
    };
  });
}

export type { ChildProcess };
