// Serves a fixture over PeakTock's socket, so the card can be checked without PeakTock.
// Quit PeakTock first: only one process can serve the socket.
//
//   npm run fake-peaktock -- normal         answer with fixtures/normal.json, dated today
//   npm run fake-peaktock -- earlier-day    answer with fixtures/earlier-day.json, dated yesterday
//   npm run fake-peaktock -- malformed      answer with fixtures/malformed.json as is
//   npm run fake-peaktock -- silent         accept connections and never answer (timeout)
//   npm run fake-peaktock -- error-<code>   answer today with {"error":"<code>","v":2}
//
// Options after the name:
//   --slow             wait 1.5 s before each stats reply (the card gives up at 2 s)
//   --fail-disconnect  never confirm Disconnect, so sharing stays on
//
// Like PeakTock, it owns the sharing decision in memory: off at every start,
// on after Connect, off after Disconnect. A stats reply still waiting when
// Disconnect arrives gets {"error":"notConnected","v":2}. Valid fixtures get
// today's local date and the current time at each request.
//
// Like PeakTock, it does not start if something already answers on the socket,
// and it replaces a socket left by a crash. Stop with Ctrl-C; Node removes its
// own socket on close. Nothing else is written.

import { chmod, lstat, mkdir, readFile, readdir, unlink } from "node:fs/promises";
import { createConnection, createServer } from "node:net";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Must match SOCKET_PATH in src/socket.ts. Messages name only SOCKET_LABEL and
// error codes, so output shared in a bug report does not carry the home folder
// or account name.
const SOCKET_LABEL = "PeakTock Raycast/peaktock.sock";
const SOCKET_PATH = join(homedir(), "Library", "Application Support", "PeakTock Raycast", "peaktock.sock");
const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures");

function fail(message, error) {
  const code = error && typeof error === "object" && "code" in error ? ` (${error.code})` : "";
  console.error(`fake-peaktock: ${message} for ${SOCKET_LABEL}${code}`);
  process.exit(1);
}
process.on("uncaughtException", (error) => fail("Unexpected error", error));
process.on("unhandledRejection", (error) => fail("Unexpected error", error));

function localDate(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const [name = "", ...flags] = process.argv.slice(2);
const OPTIONS = ["--slow", "--fail-disconnect"];
const fixtures = (await readdir(FIXTURES)).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""));
if (
  (!fixtures.includes(name) && name !== "silent" && !name.startsWith("error-")) ||
  flags.some((flag) => !OPTIONS.includes(flag))
) {
  console.error(
    `Usage: npm run fake-peaktock -- <${[...fixtures, "silent", "error-<code>"].join("|")}> [${OPTIONS.join("] [")}]`,
  );
  process.exit(1);
}
const SLOW_MS = flags.includes("--slow") ? 1_500 : 0;
const FAIL_DISCONNECT = flags.includes("--fail-disconnect");

async function replyLine() {
  if (name.startsWith("error-")) return JSON.stringify({ error: name.slice("error-".length), v: 2 });
  const text = await readFile(join(FIXTURES, `${name}.json`), "utf8");
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    return text.replace(/\n/g, " ");
  }
  if (json && typeof json === "object" && "date" in json) {
    const now = new Date();
    const day = new Date(now);
    if (name === "earlier-day") day.setDate(day.getDate() - 1);
    json.date = localDate(day);
    json.timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    json.generatedAt = name === "earlier-day" ? day.setHours(23, 0, 0, 0) : now.getTime();
  }
  return JSON.stringify(json);
}

try {
  await mkdir(dirname(SOCKET_PATH), { recursive: true, mode: 0o700 });
} catch (error) {
  fail("Can't create the folder", error);
}
const answers = () =>
  new Promise((resolve) => {
    const probe = createConnection({ path: SOCKET_PATH });
    probe.once("connect", () => {
      probe.destroy();
      resolve(true);
    });
    probe.once("error", () => resolve(false));
  });

let existing;
try {
  existing = await lstat(SOCKET_PATH);
} catch {
  // Nothing at the path: free to serve.
}
if (existing) {
  if (!existing.isSocket()) fail("Something other than a socket is at the path");
  if (await answers()) fail("PeakTock or another fake server is serving. Quit it first");
  await unlink(SOCKET_PATH); // Left by a crash.
}

// In memory only, like PeakTock: every start begins with sharing off.
let sharing = false;
/** Stats replies still waiting, answered with notConnected at Disconnect. */
const waiting = new Set();
const NOT_CONNECTED = '{"error":"notConnected","v":2}';

function answer(socket, line) {
  if (!socket.destroyed && socket.writable) socket.end(`${line}\n`);
}

function setSharing(on) {
  if (sharing !== on) console.log(`Sharing ${on ? "on" : "off"}.`);
  sharing = on;
  if (on) return;
  for (const socket of waiting) answer(socket, NOT_CONNECTED);
  waiting.clear();
}

const server = createServer((socket) => {
  socket.on("error", () => undefined);
  socket.on("close", () => waiting.delete(socket));
  let buffer = "";
  socket.on("data", async (chunk) => {
    if (name === "silent") return;
    buffer += chunk.toString("utf8");
    const newline = buffer.indexOf("\n");
    if (newline < 0) return;
    let request;
    try {
      request = JSON.parse(buffer.slice(0, newline));
    } catch {
      return answer(socket, '{"error":"badRequest","v":2}');
    }
    // Like PeakTock: the version is checked before any operation runs.
    if (request?.v !== 2) return answer(socket, '{"error":"unsupportedVersion","v":2}');
    const op = request.op;
    if (op === "connect") {
      setSharing(true);
      return answer(socket, '{"sharing":"on","v":2}');
    }
    if (op === "disconnect") {
      if (FAIL_DISCONNECT) return console.log("Disconnect received and not confirmed (--fail-disconnect).");
      setSharing(false);
      return answer(socket, '{"sharing":"off","v":2}');
    }
    if (op !== "today") return answer(socket, '{"error":"unknownOp","v":2}');
    if (!sharing) return answer(socket, NOT_CONNECTED);
    waiting.add(socket);
    if (SLOW_MS) await new Promise((resolve) => setTimeout(resolve, SLOW_MS));
    const line = await replyLine();
    // Answered with notConnected by a Disconnect meanwhile.
    if (!waiting.delete(socket)) return;
    answer(socket, line);
  });
});
server.on("error", (error) => fail("Can't serve", error));
server.listen(SOCKET_PATH, async () => {
  try {
    await chmod(SOCKET_PATH, 0o600);
  } catch (error) {
    fail("Can't set the socket mode", error);
  }
  console.log(`Serving "${name}" at ${SOCKET_LABEL}. Ctrl-C to stop.`);
});

// Node removes its own socket when the server closes.
const stop = () => server.close(() => process.exit(0));
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
