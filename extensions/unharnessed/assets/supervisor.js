/* eslint-disable */
// Run supervisor for Unharnessed for Raycast.
//
// Usage: node supervisor.js <runDir> <binary> [...args]
//
// Started detached by the extension so a run outlives Raycast. It spawns
// Unharnessed, keeps a compact events log (without the streaming deltas that
// repeat the whole partial message), reduces the event stream into state.json,
// writes a heartbeat, and records the exit code. It is the only writer of
// state.json, events.jsonl and stderr.log in its run folder.
//
// The extension also loads this file as a module to reuse `reduceEvent` and
// `initialState` when a run had to be started without a supervisor.

"use strict";

const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const HEARTBEAT_MS = 5000;
const FLUSH_MS = 1000;
const MAX_TEXT = 4000;

function initialState() {
  return {
    version: 1,
    supervised: true,
    supervisorPid: null,
    childPid: null,
    startedAt: null,
    heartbeatAt: null,
    sessionId: null,
    sessionCwd: null,
    goal: null,
    usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0 },
    assistantMessages: 0,
    lastAssistantText: null,
    lastStopReason: null,
    lastError: null,
    model: null,
    compactions: 0,
    eventCount: 0,
    exit: null,
  };
}

function textOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((part) => part && part.type === "text" && typeof part.text === "string")
    .map((part) => part.text)
    .join("\n")
    .trim();
}

function clip(text) {
  if (typeof text !== "string") return null;
  return text.length > MAX_TEXT ? text.slice(0, MAX_TEXT) + "…" : text;
}

function num(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

// Pure reducer: returns the next state for one parsed event. Unknown events
// leave the state unchanged apart from the event count.
function reduceEvent(state, event) {
  if (!event || typeof event !== "object") return state;
  const next = Object.assign({}, state, { eventCount: state.eventCount + 1 });

  switch (event.type) {
    case "session":
      next.sessionId = typeof event.id === "string" ? event.id : next.sessionId;
      next.sessionCwd = typeof event.cwd === "string" ? event.cwd : next.sessionCwd;
      break;
    case "message_end": {
      const message = event.message || {};
      if (message.role !== "assistant") break;
      const usage = message.usage || {};
      next.usage = {
        input: next.usage.input + num(usage.input),
        output: next.usage.output + num(usage.output),
        cacheRead: next.usage.cacheRead + num(usage.cacheRead),
        cacheWrite: next.usage.cacheWrite + num(usage.cacheWrite),
        cost: next.usage.cost + num(usage.cost && usage.cost.total),
      };
      next.assistantMessages = state.assistantMessages + 1;
      next.lastStopReason = typeof message.stopReason === "string" ? message.stopReason : null;
      if (typeof message.model === "string") next.model = message.model;
      const text = textOf(message.content);
      if (text) next.lastAssistantText = clip(text);
      if (message.stopReason === "error" && message.errorMessage) next.lastError = clip(String(message.errorMessage));
      break;
    }
    case "goal_update":
      if (event.goal && typeof event.goal === "object") next.goal = event.goal;
      break;
    case "compaction_end":
      next.compactions = state.compactions + 1;
      break;
    case "auto_retry_end":
      if (event.success === false && event.finalError) next.lastError = clip(String(event.finalError));
      break;
    case "error":
      if (event.message) next.lastError = clip(String(event.message));
      break;
    default:
      break;
  }
  return next;
}

// Drops the parts of an event that only matter while streaming.
function compactEvent(event) {
  if (!event || typeof event !== "object") return null;
  if (event.type === "message_update" || event.type === "tool_execution_update") return null;
  if (event.type === "agent_end") return { type: "agent_end" };
  return event;
}

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

// Writes through a temporary file and a rename. On Windows a reader or an
// indexer holding the file makes the rename fail for a moment: retry with a
// pause, for up to `deadlineMs`.
function writeJsonAtomic(file, value, deadlineMs) {
  const tmp = file + "." + process.pid + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(value));
  const stopAt = Date.now() + (deadlineMs || 500);
  for (;;) {
    try {
      fs.renameSync(tmp, file);
      return;
    } catch (error) {
      if (Date.now() >= stopAt) {
        try {
          fs.unlinkSync(tmp);
        } catch {
          // Nothing to clean up.
        }
        throw error;
      }
      sleepSync(50);
    }
  }
}

const EXIT_DRAIN_MS = 3000;
const KILL_GRACE_MS = 10000;

function main(argv) {
  const [runDir, binary, ...args] = argv;
  if (!runDir || !binary) {
    process.stderr.write("usage: supervisor.js <runDir> <binary> [...args]\n");
    process.exit(2);
  }

  const statePath = path.join(runDir, "state.json");
  const events = fs.createWriteStream(path.join(runDir, "events.jsonl"), { flags: "a" });
  const stderrLog = fs.createWriteStream(path.join(runDir, "stderr.log"), { flags: "a" });
  const note = (text) => {
    try {
      stderrLog.write("[supervisor] " + text + "\n");
    } catch {
      // The log itself is unusable.
    }
  };
  events.on("error", (error) => note("events.jsonl: " + String(error)));
  stderrLog.on("error", () => undefined);

  let state = initialState();
  state.supervisorPid = process.pid;
  state.startedAt = new Date().toISOString();
  state.heartbeatAt = state.startedAt;
  let dirty = true;
  let finished = false;
  let child;
  let buffer = "";

  const flush = (deadlineMs) => {
    if (!dirty) return true;
    dirty = false;
    try {
      writeJsonAtomic(statePath, state, deadlineMs);
      return true;
    } catch (error) {
      dirty = true;
      note("could not write state.json: " + String(error));
      return false;
    }
  };

  const endStream = (stream) =>
    new Promise((resolve) => {
      if (stream.destroyed || stream.writableFinished) return resolve();
      stream.once("error", resolve);
      stream.end(resolve);
    });

  let flushTimer;
  let heartbeatTimer;
  let drainTimer;

  const finish = (code, signal, spawnError) => {
    if (finished) return;
    finished = true;
    clearInterval(flushTimer);
    clearInterval(heartbeatTimer);
    clearTimeout(drainTimer);
    if (buffer) handleLine(buffer);
    buffer = "";
    const now = new Date().toISOString();
    state = Object.assign({}, state, {
      heartbeatAt: now,
      exit: {
        code: typeof code === "number" ? code : null,
        signal: signal || null,
        endedAt: now,
        spawnError: spawnError || null,
      },
    });
    dirty = true;
    // The exit record is what gives the run its verdict: insist for up to 5 s.
    flush(5000);
    Promise.all([endStream(events), endStream(stderrLog)]).then(() => process.exit(0));
  };

  process.on("uncaughtException", (error) => {
    note("crashed: " + (error && error.stack ? error.stack : String(error)));
    if (child && child.exitCode === null) {
      try {
        child.kill("SIGTERM");
      } catch {
        // Already gone.
      }
    }
    finish(null, null, "supervisor crashed: " + String(error));
  });

  try {
    child = spawn(binary, args, {
      cwd: process.cwd(),
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
  } catch (error) {
    note("spawn failed: " + String(error));
    finish(null, null, String(error));
    return;
  }

  state.childPid = child.pid || null;
  flush();

  function handleLine(line) {
    if (!line.trim()) return;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      // Not an event (for example the kernel bootstrap output): keep it with stderr.
      stderrLog.write("[stdout] " + line + "\n");
      return;
    }
    if (!event || typeof event !== "object") return;
    state = reduceEvent(state, event);
    dirty = true;
    const kept = compactEvent(event);
    if (kept) events.write(JSON.stringify(kept) + "\n");
  }

  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    buffer += chunk;
    let index;
    while ((index = buffer.indexOf("\n")) !== -1) {
      handleLine(buffer.slice(0, index));
      buffer = buffer.slice(index + 1);
    }
  });
  child.stderr.on("data", (chunk) => stderrLog.write(chunk));
  child.stdout.on("error", () => undefined);
  child.stderr.on("error", () => undefined);

  flushTimer = setInterval(() => flush(), FLUSH_MS);
  heartbeatTimer = setInterval(() => {
    state = Object.assign({}, state, { heartbeatAt: new Date().toISOString() });
    dirty = true;
    flush();
  }, HEARTBEAT_MS);

  child.on("error", (error) => {
    note(String(error));
    finish(null, null, String(error));
  });
  // "close" waits until every holder of the pipes is gone. A server the agent
  // started may keep them open after Unharnessed exits: after "exit", give the
  // pipes a moment to drain, then record the exit anyway.
  child.on("exit", (code, signal) => {
    drainTimer = setTimeout(() => {
      child.stdout.destroy();
      child.stderr.destroy();
      finish(code, signal);
    }, EXIT_DRAIN_MS);
  });
  child.on("close", (code, signal) => finish(code, signal));

  // A kill of the process group reaches the supervisor too: forward it, stay
  // alive to record how the child ended, and force it after a grace period.
  let forceTimer;
  const forward = (signal) => {
    try {
      child.kill(signal);
    } catch {
      // The child is already gone.
    }
    if (!forceTimer) {
      forceTimer = setTimeout(() => {
        if (child.exitCode === null && child.signalCode === null) {
          note("child ignored " + signal + ", sending SIGKILL");
          try {
            child.kill("SIGKILL");
          } catch {
            // Already gone.
          }
        }
      }, KILL_GRACE_MS);
      forceTimer.unref();
    }
  };
  process.on("SIGTERM", () => forward("SIGTERM"));
  process.on("SIGINT", () => forward("SIGINT"));
  process.on("SIGHUP", () => forward("SIGHUP"));
}

module.exports = { initialState, reduceEvent, compactEvent };

if (require.main === module) {
  main(process.argv.slice(2));
}
