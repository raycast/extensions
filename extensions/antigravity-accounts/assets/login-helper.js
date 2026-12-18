#!/usr/bin/env node
/**
 * Cross-platform sign-in helper.
 *
 * Starts agy-auth login --no-browser, publishes the authorization URL to
 * session.json, then feeds the code written to code.txt back to stdin.
 * A previous helper is evicted so only one PKCE session can be alive.
 */
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");

const argv = process.argv.slice(2);
function option(name, fallback) {
  const index = argv.indexOf("--" + name);
  return index >= 0 && argv[index + 1] !== undefined ? argv[index + 1] : fallback;
}

const binary = option("binary");
const alias = option("alias", "work");
const stateDir = option("state-dir");
const agy = option("agy", "");
if (!binary || !stateDir) {
  console.error("usage: login-helper.js --binary <agy-auth> --state-dir <dir> [--alias name] [--agy path]");
  process.exit(2);
}

fs.mkdirSync(stateDir, { recursive: true });
const sessionPath = path.join(stateDir, "session.json");
const codePath = path.join(stateDir, "code.txt");
const pidPath = path.join(stateDir, "helper.pid");
const cancelPath = path.join(stateDir, "cancel.flag");
try {
  fs.rmSync(codePath, { force: true });
} catch {}

try {
  const previous = parseInt(fs.readFileSync(pidPath, "utf8").trim(), 10);
  if (previous && previous !== process.pid) {
    try {
      process.kill(previous);
    } catch {}
  }
} catch {}
fs.writeFileSync(pidPath, String(process.pid));

const DEADLINE = Date.now() + 5 * 60 * 1000;
const expiresAt = new Date(DEADLINE).toISOString();
let url = "";
let output = "";
let codeSent = false;
let finished = false;

function writeSession(status, message) {
  const payload = {
    status,
    url,
    message,
    expires_at: expiresAt,
    code_sent: codeSent,
    updatedAt: new Date().toISOString(),
  };
  const temp = sessionPath + ".tmp";
  fs.writeFileSync(temp, JSON.stringify(payload));
  fs.renameSync(temp, sessionPath);
}

writeSession("starting", "");

const args = ["login", "--no-browser", "--alias", alias];
if (agy) args.push("--agy", agy);

const child = spawn(binary, args, { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
child.stdout.setEncoding("utf8");
child.stderr.setEncoding("utf8");
child.stdout.on("data", onOutput);
child.stderr.on("data", onOutput);
// agy-auth may exit before a late code is written. Without this listener the
// failed stdin write becomes an uncaught EPIPE; the exit handler reports it.
child.stdin.on("error", () => {});

function onOutput(chunk) {
  if (finished) return;
  output += chunk;
  if (url) return;
  // Require whitespace after the URL: a pipe read can split it mid-way.
  const match = output.match(/https:\/\/accounts\.google\.com\/\S+(?=\s)/);
  if (!match) return;
  url = match[0];
  writeSession("waiting", "Approve access in the browser, then paste the code.");
  openBrowser(url);
}

function openBrowser(target) {
  try {
    if (process.platform === "win32") {
      spawn("cmd.exe", ["/c", "start", "", '"' + target + '"'], { detached: true, stdio: "ignore", windowsHide: true }).unref();
    } else if (process.platform === "darwin") {
      spawn("open", [target], { detached: true, stdio: "ignore" }).unref();
    } else {
      spawn("xdg-open", [target], { detached: true, stdio: "ignore" }).unref();
    }
  } catch {}
}

child.on("error", (error) => finish("error", "Could not start agy-auth: " + error.message));
child.on("exit", (code) => finish(code === 0 ? "ok" : "error", output));

const timer = setInterval(() => {
  if (finished) return;
  if (fs.existsSync(cancelPath)) {
    cancel();
    return;
  }
  if (Date.now() >= DEADLINE) {
    try { child.kill(); } catch {}
    finish("error", "The sign-in link expired after 5 minutes. Start over to get a fresh one.");
    return;
  }
  if (codeSent) return;
  try {
    if (!fs.existsSync(codePath)) return;
    const code = fs.readFileSync(codePath, "utf8").trim();
    fs.rmSync(codePath, { force: true });
    if (!code) return;
    child.stdin.write(code + "\n");
    codeSent = true;
    writeSession("verifying", "Checking the authorization code.");
  } catch {}
}, 200);

function cancel() {
  if (finished) return;
  // Mark the attempt finished before killing agy-auth so the exit handler
  // cannot write an error into a session the UI has already abandoned.
  finished = true;
  clearInterval(timer);
  try { child.kill(); } catch {}
  try { fs.rmSync(pidPath, { force: true }); } catch {}
  setTimeout(() => process.exit(0), 50);
}

process.on("SIGINT", cancel);
process.on("SIGTERM", cancel);

function finish(status, message) {
  if (finished) return;
  finished = true;
  clearInterval(timer);
  try { fs.rmSync(pidPath, { force: true }); } catch {}
  writeSession(status, message);
  setTimeout(() => process.exit(status === "ok" ? 0 : 1), 150);
}
