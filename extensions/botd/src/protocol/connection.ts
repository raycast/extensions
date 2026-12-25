import { createConnection, type Socket } from "node:net";
import type { ClientFrame, RequestBody, ResponseBody, ServerFrame, ServerHello, Target } from "./types.ts";

export const PROTOCOL = 1;
const HELLO_TIMEOUT_MS = 5000;
const MAX_FRAME = 16 * 1024 * 1024;

/** A request the server refused, or a connection it closed with an error. */
export class BotdError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "BotdError";
    this.code = code;
  }
}

/** Splits a byte stream into frames: a 4-byte big-endian length, then that many bytes of JSON. */
export class FrameReader {
  private buffer: Buffer = Buffer.alloc(0);

  push(chunk: Buffer): unknown[] {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    const frames: unknown[] = [];
    while (this.buffer.length >= 4) {
      const length = this.buffer.readUInt32BE(0);
      if (length > MAX_FRAME) throw new BotdError("malformed", `botd sent a frame of ${length} bytes.`);
      if (this.buffer.length < 4 + length) break;
      frames.push(JSON.parse(this.buffer.subarray(4, 4 + length).toString("utf8")));
      this.buffer = this.buffer.subarray(4 + length);
    }
    return frames;
  }
}

export function encodeFrame(frame: ClientFrame): Buffer {
  const json = Buffer.from(JSON.stringify(frame), "utf8");
  const head = Buffer.alloc(4);
  head.writeUInt32BE(json.length, 0);
  return Buffer.concat([head, json]);
}

/** What arrives on one subscription. */
export type SubscriptionFrame = Extract<ServerFrame, { type: "snapshot" | "event" | "delta" | "resync" }>;
type ErrorFrame = Extract<ServerFrame, { type: "error" }>;

type Pending = { resolve: (body: ResponseBody) => void; reject: (error: Error) => void };

/**
 * One connection to a botd server over its local socket. Opening it sends
 * the hello; every request after that is matched to its answer by id.
 */
export class Connection {
  private nextCall = 1;
  private nextSubscription = 1;
  private readonly pending = new Map<number, Pending>();
  private readonly subscriptions = new Map<number, (frame: SubscriptionFrame) => void>();
  private readonly heartbeat: NodeJS.Timeout;
  private closedWith: Error | null = null;
  private lastHeard = Date.now();
  private readonly socket: Socket;
  readonly hello: ServerHello;
  /** Resolves with the reason once the connection has closed. */
  readonly closed: Promise<Error>;

  private constructor(socket: Socket, hello: ServerHello, reader: FrameReader) {
    this.socket = socket;
    this.hello = hello;
    let markClosed: (error: Error) => void = () => {};
    this.closed = new Promise((resolve) => (markClosed = resolve));
    socket.removeAllListeners("data");
    socket.on("data", (chunk: Buffer) => {
      this.lastHeard = Date.now();
      try {
        for (const frame of reader.push(chunk)) this.dispatch(frame as ServerFrame);
      } catch (error) {
        this.fail(error as Error);
      }
    });
    socket.on("error", (error) => this.fail(error));
    socket.on("close", () => {
      this.fail(new BotdError("closed", "The connection to botd closed."));
      markClosed(this.closedWith!);
    });
    // Send a heartbeat each interval, and give up on a server silent for three.
    this.heartbeat = setInterval(() => {
      if (Date.now() - this.lastHeard > 3 * hello.heartbeat_ms) {
        return this.fail(new BotdError("silent", "botd stopped answering."));
      }
      this.send({ type: "heartbeat" });
    }, hello.heartbeat_ms);
    this.heartbeat.unref();
  }

  /** Connects to the socket at `path` and exchanges hellos. */
  static open(path: string, client: string): Promise<Connection> {
    return new Promise((resolve, reject) => {
      const socket = createConnection(path);
      const reader = new FrameReader();
      const refuse = (error: NodeJS.ErrnoException) => {
        clearTimeout(timer);
        socket.removeAllListeners("close");
        socket.destroy();
        reject(
          error.code === "ENOENT" || error.code === "ECONNREFUSED"
            ? new BotdError("not_running", `botd is not running: nothing answers at ${path}.`)
            : error,
        );
      };
      const timer = setTimeout(
        () =>
          refuse(
            new BotdError("no_hello", `botd did not answer at ${path} within ${HELLO_TIMEOUT_MS / 1000} seconds.`),
          ),
        HELLO_TIMEOUT_MS,
      );
      socket.once("error", refuse);
      socket.once("close", () => refuse(new BotdError("closed", "botd closed the connection before its hello.")));
      socket.once("connect", () => socket.write(encodeFrame({ type: "hello", protocol: PROTOCOL, client })));
      socket.on("data", (chunk: Buffer) => {
        let frames: unknown[];
        try {
          frames = reader.push(chunk);
        } catch (error) {
          return refuse(error as NodeJS.ErrnoException);
        }
        const first = frames.shift() as ServerFrame | undefined;
        if (!first) return;
        clearTimeout(timer);
        socket.off("error", refuse);
        socket.removeAllListeners("close");
        if (first.type === "error") {
          socket.destroy();
          return reject(new BotdError(first.code, first.message));
        }
        if (first.type !== "hello") {
          socket.destroy();
          return reject(new BotdError("malformed", `botd answered the hello with a ${first.type} frame.`));
        }
        const connection = new Connection(socket, first, reader);
        for (const frame of frames) connection.dispatch(frame as ServerFrame);
        resolve(connection);
      });
    });
  }

  /** Sends a request and waits for its response. An error frame rejects with a BotdError. */
  request(body: RequestBody): Promise<ResponseBody> {
    if (this.closedWith) return Promise.reject(this.closedWith);
    const id = this.nextCall++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ type: "request", id, body });
    });
  }

  /**
   * Starts a subscription. Frames for it go to `onFrame`, from the
   * snapshot on, and may arrive before this resolves.
   */
  async subscribe(target: Target, onFrame: (frame: SubscriptionFrame) => void, after?: number): Promise<number> {
    const subscription = this.nextSubscription++;
    this.subscriptions.set(subscription, onFrame);
    try {
      await this.request({ method: "subscribe", subscription, target, after });
    } catch (error) {
      this.subscriptions.delete(subscription);
      throw error;
    }
    return subscription;
  }

  async unsubscribe(subscription: number): Promise<void> {
    await this.request({ method: "unsubscribe", subscription });
    this.subscriptions.delete(subscription);
  }

  /** Lets the server send `frames` more streaming deltas on a subscription. */
  credit(subscription: number, frames: number): void {
    this.send({ type: "credit", subscription, frames });
  }

  close(): void {
    clearInterval(this.heartbeat);
    this.socket.end();
  }

  private send(frame: ClientFrame): void {
    if (!this.closedWith) this.socket.write(encodeFrame(frame));
  }

  private dispatch(frame: ServerFrame): void {
    switch (frame.type) {
      case "response":
        return this.settle(frame.id, (p) => p.resolve(frame.body));
      case "error":
        return this.onError(frame);
      case "snapshot":
      case "event":
      case "delta":
      case "resync":
        this.subscriptions.get(frame.subscription)?.(frame);
        if (frame.type === "resync") this.subscriptions.delete(frame.subscription);
        return;
      default:
        // Heartbeats, and frame types a newer server added, need nothing.
        return;
    }
  }

  private onError(frame: ErrorFrame): void {
    const error = new BotdError(frame.code, frame.message);
    if (frame.id === undefined || frame.id === null) return this.fail(error);
    this.settle(frame.id, (p) => p.reject(error));
  }

  private settle(id: number, how: (pending: Pending) => void): void {
    const pending = this.pending.get(id);
    if (!pending) return;
    this.pending.delete(id);
    how(pending);
  }

  private fail(error: Error): void {
    if (this.closedWith) return;
    this.closedWith = error;
    clearInterval(this.heartbeat);
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
    this.socket.destroy();
  }
}
