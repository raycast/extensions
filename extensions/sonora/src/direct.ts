import { connect } from "node:net";
import { SOCKET } from "./platform";

/** The version of Sonora's protocol these requests are written for. Sonora turns down any other. */
const VERSION = 2;
/** How long, in milliseconds, to wait for an answer. */
const PATIENCE = 15_000;

/** What reads a value, by the arguments its command line takes. */
const READS: Record<string, unknown> = {
  current: { playback: "current-track" },
  volume: { playback: { volume: null } },
  mute: { playback: { mute: null } },
  shuffle: { playback: { shuffle: null } },
  repeat: { playback: { repeat: null } },
  like: { like: null },
  queue: { queue: "snapshot" },
  provider: { provider: { current: null } },
  providers: { provider: "list" },
  "playlist list": { playlists: "list" },
};

/** The request for a change, or nothing for the ones left to the command line. */
export function change([command, ...rest]: string[]): unknown {
  const [first, second, third] = rest;
  switch (`${command} ${rest.length}`) {
    case "play 0":
    case "pause 0":
    case "next 0":
      return { playback: command };
    case "prev 0":
      return { playback: "previous" };
    case "seek 1":
      return first === "0:00" ? { playback: { "seek-time": { to: 0 } } } : undefined;
    case "volume 1":
      return { playback: { volume: /^[+-]/.test(first) ? { by: Number(first) } : { to: Number(first) } } };
    case "mute 1":
    case "shuffle 1":
    case "repeat 1":
      return { playback: { [command]: first } };
    case "like 1":
      return { like: first };
    case "queue 1":
      return first === "clear" ? { queue: "clear-upcoming" } : undefined;
    case "queue 2":
      return first === "remove" ? { queue: { remove: { uid: second } } } : undefined;
    case "queue 3":
      return first === "move" ? { queue: { move: { uid: second, gap: Number(third) } } } : undefined;
    case "playlist 3":
      if (first === "add") return { playlists: { "add-tracks": { id: second, tracks: [third] } } };
      if (first === "remove") return { playlists: { "remove-tracks": { id: second, tracks: [third] } } };
  }
  return undefined;
}

/** Sends one line and waits for the one that answers it. Nothing if Sonora can't be reached, so nothing was sent. */
function exchange(request: unknown) {
  return new Promise<string | undefined>((resolve, reject) => {
    const socket = connect(SOCKET);
    let isSent = false;
    let answer = "";
    socket.setEncoding("utf8");
    socket.setTimeout(PATIENCE, () => {
      reject(new Error("Sonora took too long to answer"));
      socket.destroy();
    });
    socket.on("connect", () => {
      isSent = true;
      socket.write(`${JSON.stringify({ v: VERSION, body: request })}\n`);
    });
    socket.on("data", (part) => {
      answer += part;
      if (!answer.endsWith("\n")) return;
      resolve(answer);
      socket.destroy();
    });
    // Always followed by "close".
    socket.on("error", () => {});
    socket.on("close", () => (isSent ? reject(new Error("Sonora closed before answering")) : resolve(undefined)));
  });
}

type Reply = "done" | { value: Record<string, unknown> } | { failed: unknown };

/**
 * Asks the running app over the socket its command line uses, which takes far less time than starting that. Nothing if
 * the command line has to do it: it knows how to say what went wrong, and speaks the protocol of its own version.
 */
async function talk(request: unknown): Promise<{ value: unknown } | undefined> {
  const answer = request === undefined ? undefined : await exchange(request);
  if (answer === undefined) return undefined;
  const { body } = JSON.parse(answer) as { body: Reply };
  if (body === "done") return { value: undefined };
  // Refused, so nothing was changed and it can be sent again.
  if ("failed" in body) return undefined;
  return { value: Object.values(body.value)[0] };
}

export function askDirectly(args: string[]) {
  // Reading twice does no harm.
  return talk(READS[args.join(" ")]).catch(() => undefined);
}

/** Fails if Sonora may have made the change without saying so, since doing it again could make it twice. */
export async function sendDirectly(request: unknown) {
  return (await talk(request)) !== undefined;
}
