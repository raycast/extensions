import net from "node:net";
import {
  DENON_COMMANDS,
  DenonCommand,
  DenonStatus,
  formatSetVolumeCommand,
  parseMuteStatus,
  parsePowerStatus,
  parseVolumeStatus,
  withCarriageReturn,
} from "./format";

export interface DenonEndpoint {
  host: string;
  port: number;
  timeoutMs: number;
}

const RETRY_DELAY_MS = 150;
class RefusedBeforeWrite extends Error {}

export async function sendCommand(
  endpoint: DenonEndpoint,
  command: DenonCommand,
): Promise<void> {
  await sendAction(endpoint, { action: command });
}

type ActionRequest =
  | { action: DenonCommand }
  | { queries: [typeof DENON_COMMANDS.queryVolume]; decreaseBy: number };

export async function decreaseVolume(endpoint: DenonEndpoint, count: number) {
  if (!Number.isSafeInteger(count) || count < 1)
    throw new Error("Invalid volume decrease");
  await sendAction(endpoint, {
    queries: [DENON_COMMANDS.queryVolume],
    decreaseBy: count,
  });
}

async function sendAction(endpoint: DenonEndpoint, request: ActionRequest) {
  try {
    await exchange(endpoint, request);
  } catch (error) {
    // A second volume step would be unsafe after a possible write.
    if (!(error instanceof RefusedBeforeWrite)) throw error;
    await delay(RETRY_DELAY_MS);
    await exchange(endpoint, request);
  }
}

export async function queryStatus(
  endpoint: DenonEndpoint,
): Promise<DenonStatus> {
  const [power, volume, mute, input] = await queryStatusResponses(endpoint);
  return {
    power: parsePowerStatus(power),
    volume: parseVolumeStatus(volume),
    muted: parseMuteStatus(mute),
    input: input.slice(2).trim().toUpperCase(),
  };
}

async function queryStatusResponses(
  endpoint: DenonEndpoint,
): Promise<string[]> {
  try {
    return await sendStatusQueryCommands(endpoint);
  } catch {
    await delay(RETRY_DELAY_MS);
    return sendStatusQueryCommands(endpoint);
  }
}

function sendStatusQueryCommands(endpoint: DenonEndpoint): Promise<string[]> {
  return sendCommands(endpoint, [
    DENON_COMMANDS.queryPower,
    DENON_COMMANDS.queryVolume,
    DENON_COMMANDS.queryMute,
    DENON_COMMANDS.queryInput,
  ]);
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

export function sendCommands(
  endpoint: DenonEndpoint,
  commands: DenonCommand[],
): Promise<string[]> {
  if (commands.length === 0) {
    return Promise.resolve([]);
  }

  return exchange(endpoint, { queries: commands });
}

function responseMatchesCommand(response: string, command: DenonCommand) {
  switch (command) {
    case DENON_COMMANDS.queryPower:
      return parsePowerStatus(response) !== "unknown";
    case DENON_COMMANDS.queryVolume:
      return parseVolumeStatus(response) !== null;
    case DENON_COMMANDS.queryInput:
      return /^SI[^?\s]/i.test(response.trim());
    case DENON_COMMANDS.queryMute:
      return parseMuteStatus(response) !== null;
    default:
      return false;
  }
}

function exchange(
  endpoint: DenonEndpoint,
  request: ActionRequest | { queries: DenonCommand[] },
): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const responses: string[] = [];
    let buffer = "";
    let connected = false;
    let closing = false;
    const socket = net.createConnection({
      host: endpoint.host,
      port: endpoint.port,
    });
    socket.setEncoding("ascii");

    // Bound the entire exchange, including a peer that never stops sending.
    const deadline = setTimeout(() => {
      socket.destroy(new Error("The receiver didn’t respond in time."));
    }, endpoint.timeoutMs);

    socket.on("error", (error: NodeJS.ErrnoException) => {
      const message = `Could not connect to Denon CEOL receiver: ${error.message}`;
      if (!connected && error.code === "ECONNREFUSED") {
        reject(new RefusedBeforeWrite(message));
      } else {
        reject(connected ? error : new Error(message));
      }
    });
    socket.on("close", () => {
      clearTimeout(deadline);
      if (closing) resolve(responses);
      else
        reject(
          new Error("The connection closed before the receiver responded."),
        );
    });

    socket.on("connect", () => {
      connected = true;
      if ("action" in request) {
        closing = true;
        socket.end(withCarriageReturn(request.action));
      } else {
        socket.write(withCarriageReturn(request.queries[0]));
      }
    });

    socket.on("data", (data: string) => {
      // Drain until the receiver releases its control connection.
      if (closing || !("queries" in request)) return;
      buffer += data;
      if (buffer.length > 8192) {
        socket.destroy(new Error("The receiver’s response was too large."));
        return;
      }
      const lines = buffer.split(/\r\n?|\n/);
      buffer = lines.pop() ?? "";
      const current = request.queries[responses.length];
      if ("decreaseBy" in request) {
        // Use the newest valid level and write on this connection, with no
        // reconnect delay in which another remote could lower the volume.
        const level = lines
          .reverse()
          .map(parseVolumeStatus)
          .find((value) => value !== null);
        if (level === undefined) return;
        closing = true;
        if (level === 0) socket.end();
        else {
          const target = Math.max(0, level - request.decreaseBy);
          socket.end(withCarriageReturn(formatSetVolumeCommand(target, level)));
        }
        return;
      }
      const reply = lines.find((line) => responseMatchesCommand(line, current));
      if (reply === undefined) return;

      responses.push(reply.trim());
      const next = request.queries[responses.length];
      if (next) {
        socket.write(withCarriageReturn(next));
      } else {
        closing = true;
        socket.end();
      }
    });
  });
}
