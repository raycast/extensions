import { uuidv7 as uuid } from "./protocol/ids.ts";
import { BotdError, Connection, type SubscriptionFrame } from "./protocol/connection.ts";
import type {
  CommandOutcome,
  ProjectCommand,
  RequestAnswer,
  ServerInfo,
  ShellSnapshot,
  Target,
  ThreadCommand,
} from "./protocol/types.ts";
import { applyDelta, applyRecord, fromSnapshot, replyOf, turnIsOver, type Transcript } from "./transcript.ts";

export const CLIENT = "botd-raycast 0.1.0";

export function connect(socketPath: string): Promise<Connection> {
  return Connection.open(socketPath, CLIENT);
}

/** Opens a connection for one job and closes it after. */
export async function withBotd<T>(socketPath: string, job: (conn: Connection) => Promise<T>): Promise<T> {
  const conn = await connect(socketPath);
  try {
    return await job(conn);
  } finally {
    conn.close();
  }
}

export async function describeServer(conn: Connection): Promise<ServerInfo> {
  const body = await conn.request({ method: "describe_server" });
  if (body.kind !== "server") throw unexpected(body.kind);
  return body;
}

/**
 * Takes one snapshot of a target and ends the subscription. The snapshot
 * can arrive before the subscribe's response, so this waits for both
 * before it unsubscribes.
 */
async function snapshotOf<T>(
  conn: Connection,
  target: Target,
  read: (frame: SubscriptionFrame) => T | undefined,
): Promise<T> {
  let found: (value: T) => void = () => {};
  let lost: (error: Error) => void = () => {};
  const snapshot = new Promise<T>((resolve, reject) => ((found = resolve), (lost = reject)));
  const subscription = await conn.subscribe(target, (frame) => {
    if (frame.type === "resync") return lost(new BotdError("resync", "botd dropped the stream. Try again."));
    const value = read(frame);
    if (value !== undefined) found(value);
  });
  try {
    return await snapshot;
  } finally {
    await conn.unsubscribe(subscription).catch(() => {});
  }
}

/** Projects, thread summaries and the decision queue, as of now. */
export function readShell(conn: Connection): Promise<ShellSnapshot> {
  return snapshotOf(conn, { kind: "shell" }, (frame) =>
    frame.type === "snapshot" && frame.body.kind === "shell" ? frame.body : undefined,
  );
}

/** A thread's transcript, as of now. */
export function readThread(conn: Connection, thread: string): Promise<Transcript> {
  return snapshotOf(conn, { kind: "thread", thread }, (frame) =>
    frame.type === "snapshot" && frame.body.kind === "thread" ? fromSnapshot(frame.body.stream) : undefined,
  );
}

async function threadCommand(conn: Connection, thread: string, command: ThreadCommand): Promise<void> {
  const body = await conn.request({ method: "thread_command", thread, command_id: uuid(), command });
  if (body.kind !== "outcome") throw unexpected(body.kind);
  check(body);
}

async function projectCommand(conn: Connection, project: string, command: ProjectCommand): Promise<void> {
  const body = await conn.request({ method: "project_command", project, command_id: uuid(), command });
  if (body.kind !== "outcome") throw unexpected(body.kind);
  check(body);
}

export async function createProject(conn: Connection, root: string, title: string): Promise<string> {
  const project = uuid();
  await projectCommand(conn, project, { type: "create", root, title });
  return project;
}

/** Starts a session in a project with the server's default provider, model and permission mode. */
export async function startSession(
  conn: Connection,
  input: { project: string; title: string; text: string },
): Promise<{ thread: string; turn: string }> {
  if (!input.text.trim()) throw new BotdError("rejected:empty_message", "The message is empty.");
  const { defaults, providers } = await describeServer(conn);
  const provider = defaults.provider ?? providers[0]?.instance;
  if (!provider) throw new BotdError("no_provider", "botd has no provider configured. Run bot config to add one.");
  const thread = uuid();
  await threadCommand(conn, thread, {
    type: "create",
    project: input.project,
    title: input.title,
    provider,
    model: defaults.model,
    permission_mode: defaults.permission_mode,
  });
  const { turn } = await sendMessage(conn, thread, input.text);
  return { thread, turn };
}

export async function sendMessage(conn: Connection, thread: string, text: string): Promise<{ turn: string }> {
  const turn = uuid();
  await threadCommand(conn, thread, { type: "send_message", turn, item: uuid(), message: { text } });
  return { turn };
}

export function interrupt(conn: Connection, thread: string, turn: string): Promise<void> {
  return threadCommand(conn, thread, { type: "interrupt", turn });
}

export function setArchived(conn: Connection, thread: string, archived: boolean): Promise<void> {
  return threadCommand(conn, thread, { type: "set_archived", archived });
}

export function answer(conn: Connection, thread: string, request: string, answer: RequestAnswer): Promise<void> {
  return threadCommand(conn, thread, { type: "answer_request", request, answer });
}

export type TurnResult = { state: "settled" | "running" | "waiting"; reply: string; transcript: Transcript };

/**
 * Follows a thread until `turn` is over, a decision opens on it, or
 * `timeoutMs` passes, and returns the agent's reply so far.
 */
export async function waitForTurn(
  conn: Connection,
  thread: string,
  turn: string,
  timeoutMs: number,
): Promise<TurnResult> {
  let t: Transcript = { id: thread, thread: null, version: 0, live: {} };
  let subscription: number | undefined;
  const result = await new Promise<TurnResult>((resolve, reject) => {
    const settle = (state: TurnResult["state"]) => resolve({ state, reply: replyOf(t, turn), transcript: t });
    const timer = setTimeout(() => settle("running"), timeoutMs);
    const check = () => {
      const current = t.thread?.turns.find((x) => x.id === turn);
      if (current && turnIsOver(current)) return (clearTimeout(timer), settle("settled"));
      if (t.thread?.requests.some((x) => x.turn === turn && !x.resolution))
        return (clearTimeout(timer), settle("waiting"));
    };
    conn
      .subscribe({ kind: "thread", thread }, (frame) => {
        if (frame.type === "snapshot" && frame.body.kind === "thread") t = fromSnapshot(frame.body.stream);
        else if (frame.type === "event" && frame.body.kind === "thread") t = applyRecord(t, frame.body);
        else if (frame.type === "delta") t = applyDelta(t, frame.delta);
        else if (frame.type === "resync")
          return (
            clearTimeout(timer),
            reject(new BotdError("resync", "botd dropped the session's stream. Try again."))
          );
        check();
      })
      .then(
        (id) => (subscription = id),
        (error) => (clearTimeout(timer), reject(error)),
      );
  });
  if (subscription !== undefined) await conn.unsubscribe(subscription).catch(() => {});
  return result;
}

function check(outcome: CommandOutcome): void {
  if (outcome.result === "accepted") return;
  const r = outcome.rejection;
  throw new BotdError(`rejected:${r.type}`, rejectionMessage(r.type));
}

function rejectionMessage(type: string): string {
  switch (type) {
    case "empty_message":
      return "The message is empty.";
    case "request_not_open":
      return "That decision was already answered.";
    case "another_turn_unsettled":
      return "The session is still working on another message.";
    case "provider_not_configured":
      return "The session's provider is not configured on this server.";
    case "removed":
      return "That project was removed.";
    default:
      return `botd refused the command (${type.replaceAll("_", " ")}).`;
  }
}

function unexpected(kind: string): BotdError {
  return new BotdError("malformed", `botd answered with an unexpected ${kind} response.`);
}
