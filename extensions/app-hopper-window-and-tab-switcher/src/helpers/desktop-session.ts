import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { OSA_TIMEOUT_MS } from "./applescript";
import { getNativeExecutable, nativeHelperArguments } from "./swift-package";

const MAX_RESPONSE_LENGTH = 10 * 1024 * 1024;
const SESSION_ENDED_MESSAGE = "Desktop helper stopped. Refresh the list.";

interface QueuedRequest {
  args: string[];
  resolve: (value: string) => void;
  reject: (error: unknown) => void;
}

interface ActiveRequest {
  request: QueuedRequest;
  timer: NodeJS.Timeout;
}

let session: DesktopSession | undefined;

/** A new process pays for its WindowServer and Accessibility connections again; this one keeps them. */
class DesktopSession {
  private readonly onHostExit = () => this.child?.kill();
  private readonly queue: QueuedRequest[] = [];
  private child?: ChildProcessWithoutNullStreams;
  private buffer = "";
  private stopped = false;
  private active?: ActiveRequest;

  constructor(private readonly binary: string) {
    process.once("exit", this.onHostExit);
  }

  request(args: string[], signal?: AbortSignal): Promise<string> {
    if (this.stopped) return Promise.reject(new Error(SESSION_ENDED_MESSAGE));
    return new Promise<string>((resolve, reject) => {
      signal?.throwIfAborted();
      const request: QueuedRequest = {
        args,
        resolve: (value) => {
          cleanup();
          resolve(value);
        },
        reject: (error) => {
          cleanup();
          reject(error);
        },
      };
      const cancel = () => {
        const index = this.queue.indexOf(request);
        if (index >= 0) this.queue.splice(index, 1);
        request.reject(signal!.reason);
        if (this.active?.request === request) this.abandonActiveRequest();
      };
      const cleanup = () => signal?.removeEventListener("abort", cancel);
      signal?.addEventListener("abort", cancel, { once: true });
      this.queue.push(request);
      this.sendNextRequest();
    });
  }

  /**
   * The helper cannot abandon a scan it has started, and a slow one would hold up every request behind it.
   * A cancelled scan therefore ends its process, as it did when each scan had its own.
   */
  private abandonActiveRequest(): void {
    if (!this.active) return;
    clearTimeout(this.active.timer);
    this.active = undefined;
    this.buffer = "";
    const child = this.child;
    this.child = undefined;
    child?.kill();
    // One signal can cancel the requests waiting behind this one too. Let them leave the queue first, so a
    // new process starts only for a request that is still wanted.
    queueMicrotask(() => this.sendNextRequest());
  }

  private start(): ChildProcessWithoutNullStreams {
    const child = spawn(this.binary, nativeHelperArguments("macos-session", []), { stdio: "pipe" });
    // A replaced process still reports its output and its exit. Only the current one speaks for the session.
    const current =
      <Args extends unknown[]>(handler: (...args: Args) => void) =>
      (...args: Args) => {
        if (this.child === child) handler(...args);
      };
    child.stdout.setEncoding("utf8");
    child.stdout.on(
      "data",
      current((chunk: string) => this.receiveOutput(chunk)),
    );
    child.stderr.on("data", () => {});
    child.on(
      "error",
      current(() => this.stop(new Error("Unable to start the desktop helper. Refresh the list."))),
    );
    child.on(
      "exit",
      current(() => this.stop(new Error(SESSION_ENDED_MESSAGE))),
    );
    child.stdin.on(
      "error",
      current(() => this.stop(new Error(SESSION_ENDED_MESSAGE))),
    );
    return child;
  }

  private sendNextRequest(): void {
    if (this.active || this.stopped) return;
    const request = this.queue.shift();
    if (!request) return;
    const child = (this.child ??= this.start());
    const timer = setTimeout(() => this.stop(new Error("Desktop helper timed out. Refresh the list.")), OSA_TIMEOUT_MS);
    this.active = { request, timer };
    try {
      child.stdin.write(JSON.stringify(request.args) + "\n");
    } catch {
      this.stop(new Error(SESSION_ENDED_MESSAGE));
    }
  }

  private receiveOutput(chunk: string): void {
    this.buffer += chunk;
    if (this.buffer.length > MAX_RESPONSE_LENGTH) {
      this.stop(new Error("Desktop response is too large"));
      return;
    }

    const newline = this.buffer.indexOf("\n");
    if (newline < 0) return;
    const line = this.buffer.slice(0, newline);
    this.buffer = this.buffer.slice(newline + 1);
    const active = this.active;
    if (!active || this.buffer.length > 0) {
      this.stop(new Error("Invalid desktop helper response"));
      return;
    }

    this.active = undefined;
    clearTimeout(active.timer);
    try {
      const response = JSON.parse(line) as { error?: unknown } | null;
      if (typeof response?.error === "string") active.request.reject(new Error(response.error));
      else active.request.resolve(line);
    } catch {
      active.request.reject(new Error("Invalid desktop helper response"));
    }
    this.sendNextRequest();
  }

  private stop(error: Error): void {
    if (this.stopped) return;
    this.stopped = true;
    if (session === this) session = undefined;
    process.removeListener("exit", this.onHostExit);
    this.child?.kill();
    if (this.active) {
      clearTimeout(this.active.timer);
      this.active.request.reject(error);
      this.active = undefined;
    }
    for (const request of this.queue) request.reject(error);
    this.queue.length = 0;
  }
}

/** Runs one desktop query in the shared session. A failed session is replaced by the next request. */
export async function runDesktopSession(args: string[], signal?: AbortSignal): Promise<string> {
  try {
    signal?.throwIfAborted();
    const binary = await getNativeExecutable();
    signal?.throwIfAborted();
    session ??= new DesktopSession(binary);
    return await session.request(args, signal);
  } catch (error) {
    // A cancelled caller reports its cancellation, even if the helper also failed.
    signal?.throwIfAborted();
    throw error;
  }
}
