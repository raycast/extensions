/**
 * Measures how long each command takes: npm run benchmark
 * For 50 runs of each, and a playlist of your choice to add to and remove from: npm run benchmark -- 50 "My Playlist"
 * It only reads from Sonora, so your music, queue and playlists stay as they are.
 */
import { execFile, execFileSync } from "node:child_process";
import { existsSync, globSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { connect } from "node:net";
import { cpus, homedir, release, tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const root = join(import.meta.dirname, "..");
const SONORA = "/Applications/Sonora.app/Contents/MacOS/sonora";
/** Waits for an answer from the internet, so its time says little about the extension. */
const ONLINE = ["copy-link"];
const RUNS = Number(process.argv[2] ?? 20);
const PLAYLIST = process.argv[3];

function stop(message) {
  console.error(message);
  process.exit(1);
}

/** Sends one request over a new connection, as a command does. */
function ask(body) {
  return new Promise((resolve, reject) => {
    const socket = connect(join(tmpdir(), "sonora.sock"));
    let answer = "";
    socket.setEncoding("utf8");
    socket.on("connect", () => socket.write(`${JSON.stringify({ v: 2, body })}\n`));
    socket.on("data", (part) => {
      answer += part;
      if (!answer.endsWith("\n")) return;
      socket.destroy();
      const { value } = JSON.parse(answer).body;
      if (value) resolve(Object.values(value)[0]);
      else reject(new Error("Sonora refused the request. Its version may not match this benchmark."));
    });
    socket.on("error", () => reject(new Error("Sonora isn't running.")));
  });
}

/** Raycast runs commands with a Node.js of its own. */
function findNode() {
  const own = globSync(join(homedir(), "Library/Application Support/com.raycast.macos/NodeJS/runtime/*/bin/node"));
  own.sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  return own.at(-1) ?? process.execPath;
}

function summary(name, times) {
  const sorted = times.toSorted((a, b) => a - b);
  const middle = sorted.length / 2;
  const median = (sorted[Math.ceil(middle) - 1] + sorted[Math.floor(middle)]) / 2;
  return { "": name, "Median (ms)": Number(median.toFixed(1)), "Slowest (ms)": Number(sorted.at(-1).toFixed(1)) };
}

if (!Number.isInteger(RUNS) || RUNS < 1) stop("Give the number of runs as a whole number, such as 20.");

const [current, playlists] = await Promise.all([ask({ playback: "current-track" }), ask({ playlists: "list" })]).catch(
  (error) => stop(error.message),
);
if (!current) stop("Play a song in Sonora first. It can be paused.");
const isFile = current.track.id?.startsWith("local:") ?? false;
const playlist = playlists.find(
  ({ id, name, owned }) => owned && id.startsWith("local-playlist:") === isFile && (!PLAYLIST || name === PLAYLIST),
);
if (!playlist) {
  stop(
    PLAYLIST ? `None of your own playlists that can hold this song is called ${PLAYLIST}.` : "Create a playlist first.",
  );
}

// The real path, since that's what Node reports for the files it loads.
const folder = realpathSync(mkdtempSync(join(tmpdir(), "sonora-benchmark-")));
process.on("exit", () => rmSync(folder, { recursive: true, force: true }));
process.on("SIGINT", () => process.exit(130));

console.log("Building…");
const build = join(folder, "build");
try {
  execFileSync(join(root, "node_modules/.bin/ray"), ["build", "-I", "-e", "dist", "-o", build], { cwd: root });
} catch (error) {
  stop(`The extension didn't build.\n${error.stdout}${error.stderr}`);
}

const node = findNode();
const { commands } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const measured = commands.filter(({ name }) => !ONLINE.includes(name));
const times = new Map(measured.map(({ name }) => [name, []]));
const problems = new Map();

// Every command once per round, so a busy moment on the Mac doesn't fall on a single one.
for (let round = 1; round <= RUNS; round++) {
  if (process.stdout.isTTY) process.stdout.write(`\rRound ${round} of ${RUNS}`);
  for (const { name, mode } of measured) {
    // Empty each time, so no command remembers the run before.
    const support = join(folder, "support");
    rmSync(support, { recursive: true, force: true });
    mkdirSync(support);
    const script = join(root, "scripts/benchmark-command.cjs");
    const { stdout } = await run(node, ["--no-warnings", script, build, name, mode, playlist.id, support], {
      timeout: 20_000,
    });
    if (!stdout) stop(`\n${name} ended without showing anything.`);
    const { time, result, isFailure, usedCommandLine } = JSON.parse(stdout);
    if (isFailure) problems.set(name, `stopped early: ${result}`);
    else if (usedCommandLine) problems.set(name, "went through Sonora's command line");
    times.get(name).push(time);
  }
}

const requests = [];
const launches = [];
for (let count = 0; count < RUNS; count++) {
  let start = performance.now();
  await ask({ playback: { volume: null } });
  requests.push(performance.now() - start);
  if (!existsSync(SONORA)) continue;
  start = performance.now();
  await run(SONORA, ["--json", "volume"]);
  launches.push(performance.now() - start);
}

const version = execFileSync(node, ["--version"], { encoding: "utf8" }).trim();
console.log(`\n${cpus()[0].model}, Darwin ${release()}, Node.js ${version}, ${RUNS} runs of each\n`);
console.table(measured.map(({ name, title }) => summary(title, times.get(name))));
console.log("\nReading the volume from Sonora");
console.table([
  summary("Straight to the app", requests),
  ...(launches.length ? [summary("Through its command line", launches)] : []),
]);
for (const [name, problem] of problems) console.log(`Note: ${name} ${problem}`);
