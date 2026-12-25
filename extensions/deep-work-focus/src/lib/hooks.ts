import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { acquireDirectoryLock, loadCatalog } from "./catalog.ts";
import { ensurePrivateDir, readFileNoFollow, supportPaths, writeAtomicJson } from "./ipc.ts";
import type { EventV1, ExtensionPreferences, Hook, HookDeliveryRecord } from "./types.ts";
import { isSelfDeeplink, isSelfRaycastExtension, validateEventV1 } from "./validate.ts";

const HOOK_TIMEOUT_MS = 10_000;
const HOOK_CLAIM_RETENTION_MS = 24 * 60 * 60 * 1000;

export type HookRuntime = {
  launchExtension: (target: {
    ownerOrAuthorName: string;
    extensionName: string;
    name: string;
    event: EventV1;
  }) => Promise<void>;
  openDeeplink: (url: string) => Promise<void>;
};

export function deeplinkRuntime(open: (url: string) => Promise<void>): HookRuntime {
  return {
    async launchExtension({ ownerOrAuthorName, extensionName, name, event }) {
      const segments = [ownerOrAuthorName, extensionName, name];
      if (segments.some((part) => part === "." || part === "..")) throw new Error("Invalid extension command path");
      const command = segments.map(encodeURIComponent).join("/");
      const context = encodeURIComponent(JSON.stringify({ event }));
      const url = `raycast://extensions/${command}?context=${context}`;
      if (isSelfDeeplink(url)) throw new Error("Recursive self-target rejected");
      await open(url);
    },
    openDeeplink: open,
  };
}

export type DrainSummary = {
  eventsProcessed: number;
  hooksRun: number;
  failures: Array<{ eventId: string; hookId: string; hookName: string; error: string }>;
  logError: string | null;
};

function sanitizeClaimFilename(eventId: string, hookId: string): string {
  const safeEvent = eventId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const safeHook = hookId.replace(/[^a-zA-Z0-9_-]/g, "_");
  return `${safeEvent}__${safeHook}.json`;
}

function tryClaimHookExecution(
  claimsDir: string,
  event: EventV1,
  hook: Hook,
): { claimed: true; claimPath: string; record: HookDeliveryRecord } | { claimed: false } {
  ensurePrivateDir(claimsDir);
  const claimPath = path.join(claimsDir, sanitizeClaimFilename(event.eventId, hook.id));
  const record: HookDeliveryRecord = {
    v: 1,
    eventId: event.eventId,
    hookId: hook.id,
    hookName: hook.name,
    event: event.event,
    status: "claimed",
    at: Date.now(),
    finishedAt: null,
    error: null,
  };
  try {
    const fd = fs.openSync(
      claimPath,
      fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | (fs.constants.O_NOFOLLOW ?? 0),
      0o600,
    );
    try {
      fs.writeSync(fd, `${JSON.stringify(record, null, 2)}\n`, undefined, "utf8");
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    return { claimed: true, claimPath, record };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EEXIST") {
      return { claimed: false };
    }
    throw err;
  }
}

function finalizeClaim(claimPath: string, record: HookDeliveryRecord, error: string | null): void {
  const updated: HookDeliveryRecord = {
    ...record,
    status: error ? "failed" : "succeeded",
    finishedAt: Date.now(),
    error,
  };
  writeAtomicJson(claimPath, updated);
}

function runProcessWithStdin(
  command: string,
  args: string[],
  stdinJson: string,
  timeoutMs: number = HOOK_TIMEOUT_MS,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["pipe", "ignore", "ignore"],
      shell: false,
    });

    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill("SIGKILL");
        reject(new Error(`Hook timed out after ${timeoutMs / 1000}s`));
      }
    }, timeoutMs);

    child.once("error", (err) => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        reject(err);
      }
    });

    child.once("close", (code, signal) => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      if (code === 0) {
        resolve();
      } else {
        const detail = signal ? `killed by ${signal}` : `exit code ${code}`;
        reject(new Error(detail));
      }
    });

    child.stdin.on("error", () => {
      // ignore EPIPE if process exits early without reading stdin
    });
    child.stdin.end(stdinJson, "utf8");
  });
}

async function dispatchHookTarget(hook: Hook, event: EventV1, runtime: HookRuntime): Promise<void> {
  const payload = JSON.stringify(event);
  switch (hook.target.kind) {
    case "extension": {
      if (isSelfRaycastExtension(hook.target.ownerOrAuthorName, hook.target.extensionName)) {
        throw new Error("Recursive self-target rejected");
      }
      await runtime.launchExtension({
        ownerOrAuthorName: hook.target.ownerOrAuthorName,
        extensionName: hook.target.extensionName,
        name: hook.target.name,
        event,
      });
      return;
    }
    case "deeplink": {
      if (!hook.target.url.startsWith("raycast://") || isSelfDeeplink(hook.target.url)) {
        throw new Error("Invalid or self-targeting raycast:// deeplink");
      }
      await runtime.openDeeplink(hook.target.url);
      return;
    }
    case "shortcut": {
      await runProcessWithStdin("/usr/bin/shortcuts", ["run", hook.target.name], payload);
      return;
    }
    case "applescript": {
      await runProcessWithStdin("/usr/bin/osascript", ["-e", hook.target.source], payload);
      return;
    }
    case "shell": {
      await runProcessWithStdin("/bin/zsh", ["-c", hook.target.source], payload);
      return;
    }
  }
}

export function escapeMarkdownInline(text: string): string {
  return text
    .replace(/[\r\n\u2028\u2029]+/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/([`*_{}[\]()#+\-.!|<>])/g, "\\$1")
    .trim();
}

export function formatSessionLogBullet(event: EventV1): string {
  const iso = new Date(event.at).toISOString();
  const safeGoal = escapeMarkdownInline(event.goal);
  const outcome = event.event === "onComplete" ? "completed" : "canceled";
  const elapsedMin = Math.round((event.elapsedMs / 60_000) * 10) / 10;
  return `- ${iso} | **${safeGoal}** | ${outcome} | ${elapsedMin}m | blocked: ${event.blockedCount} | id: \`${event.eventId}\`\n`;
}

export function appendSessionLogEntry(
  event: EventV1,
  prefs: Pick<ExtensionPreferences, "sessionLog" | "logFolder">,
): { written: boolean; error: string | null } {
  if (!prefs.sessionLog) {
    return { written: false, error: null };
  }
  if (event.event !== "onComplete" && event.event !== "onCancel") {
    return { written: false, error: null };
  }

  const folder = prefs.logFolder?.trim();
  if (!folder) {
    return { written: false, error: "Session log is enabled, but Log Folder is not configured." };
  }

  try {
    const st = fs.statSync(folder);
    if (!st.isDirectory()) {
      return { written: false, error: `Log Folder is not a directory: ${folder}` };
    }
  } catch {
    return { written: false, error: `Log Folder does not exist or is not accessible: ${folder}` };
  }

  const logPath = path.join(folder, "Deep Work Focus.md");
  try {
    let existing = "";
    if (fs.existsSync(logPath)) {
      const lst = fs.lstatSync(logPath);
      if (lst.isSymbolicLink() || !lst.isFile()) {
        return { written: false, error: `Cannot append to non-regular file: ${logPath}` };
      }
      existing = fs.readFileSync(logPath, "utf8");
      if (existing.includes(`\`${event.eventId}\``)) {
        return { written: false, error: null };
      }
    }

    const bullet = formatSessionLogBullet(event);
    const prefix = existing.length > 0 && !existing.endsWith("\n") ? "\n" : "";
    const fd = fs.openSync(
      logPath,
      fs.constants.O_APPEND | fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_NOFOLLOW,
      0o600,
    );
    try {
      fs.writeFileSync(fd, `${prefix}${bullet}`, "utf8");
    } finally {
      fs.closeSync(fd);
    }
    return { written: true, error: null };
  } catch (err) {
    return { written: false, error: `Failed to write ${logPath}: ${(err as Error).message}` };
  }
}

export function listPendingEvents(supportPath: string): Array<{ filePath: string; event: EventV1 }> {
  const eventsDir = supportPaths(supportPath).events;
  if (!fs.existsSync(eventsDir)) return [];

  const entries = fs.readdirSync(eventsDir).filter((name) => name.endsWith(".json"));
  const items: Array<{ filePath: string; event: EventV1 }> = [];
  for (const name of entries) {
    const filePath = path.join(eventsDir, name);
    try {
      const raw = readFileNoFollow(filePath);
      if (raw === null) continue;
      const event = validateEventV1(JSON.parse(raw));
      if (name === `${event.eventId}.json`) items.push({ filePath, event });
    } catch {
      // Leave malformed or unknown-version files untouched without crashing other deliveries
    }
  }

  // Process in timestamp then revision order
  items.sort((a, b) => {
    if (a.event.at !== b.event.at) return a.event.at - b.event.at;
    if (a.event.rev !== b.event.rev) return a.event.rev - b.event.rev;
    return a.event.eventId.localeCompare(b.event.eventId);
  });
  return items;
}

export function listHookDeliveryRecords(supportPath: string): HookDeliveryRecord[] {
  const claimsDir = supportPaths(supportPath).claims;
  if (!fs.existsSync(claimsDir)) return [];

  const records: HookDeliveryRecord[] = [];
  for (const name of fs.readdirSync(claimsDir)) {
    if (!name.endsWith(".json")) continue;
    try {
      const raw = readFileNoFollow(path.join(claimsDir, name));
      if (!raw) continue;
      const parsed = JSON.parse(raw) as HookDeliveryRecord;
      if (parsed && parsed.v === 1 && typeof parsed.eventId === "string" && typeof parsed.hookId === "string") {
        records.push(parsed);
      }
    } catch {
      // ignore corrupt claim files
    }
  }

  records.sort((a, b) => b.at - a.at);
  return records;
}

export function pruneOldHookClaims(supportPath: string, now: number = Date.now()): void {
  const claimsDir = supportPaths(supportPath).claims;
  if (!fs.existsSync(claimsDir)) return;
  for (const name of fs.readdirSync(claimsDir)) {
    if (!name.endsWith(".json")) continue;
    const filePath = path.join(claimsDir, name);
    try {
      const raw = readFileNoFollow(filePath);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as HookDeliveryRecord;
      if (
        parsed.v === 1 &&
        parsed.status !== "claimed" &&
        now - parsed.at > HOOK_CLAIM_RETENTION_MS &&
        !fs.existsSync(path.join(supportPaths(supportPath).events, `${parsed.eventId}.json`))
      ) {
        fs.unlinkSync(filePath);
      }
    } catch {
      // ignore
    }
  }
}

export async function drainPendingEvents(
  supportPath: string,
  prefs: ExtensionPreferences,
  runtime: HookRuntime,
): Promise<DrainSummary> {
  const summary: DrainSummary = {
    eventsProcessed: 0,
    hooksRun: 0,
    failures: [],
    logError: null,
  };

  const pending = listPendingEvents(supportPath);
  if (pending.length === 0) {
    pruneOldHookClaims(supportPath);
    return summary;
  }

  // Serialize the entire ordered drain across Raycast commands, including
  // Markdown deduplication. Claims still protect interrupted side effects.
  const release = await acquireDirectoryLock(path.join(supportPath, "delivery.lock"), 250);
  try {
    const catalog = await loadCatalog(supportPath);
    const claimsDir = supportPaths(supportPath).claims;

    for (const { filePath, event } of listPendingEvents(supportPath)) {
      const matchingHooks = catalog.hooks.filter((h) => h.enabled && h.event === event.event);

      // Run enabled matches in catalog order, isolating errors
      for (const hook of matchingHooks) {
        const claim = tryClaimHookExecution(claimsDir, event, hook);
        if (!claim.claimed) {
          // Already claimed (either completed, failed, or interrupted by crash — do NOT auto-retry)
          continue;
        }

        summary.hooksRun += 1;
        try {
          await dispatchHookTarget(hook, event, runtime);
          finalizeClaim(claim.claimPath, claim.record, null);
        } catch (err) {
          const message = (err as Error).message || String(err);
          finalizeClaim(claim.claimPath, claim.record, message);
          summary.failures.push({
            eventId: event.eventId,
            hookId: hook.id,
            hookName: hook.name,
            error: message,
          });
        }
      }

      // Optional Markdown session log on terminal events
      const logRes = appendSessionLogEntry(event, prefs);
      if (logRes.error) {
        summary.logError = logRes.error;
        const record: HookDeliveryRecord = {
          v: 1,
          eventId: event.eventId,
          hookId: "session-log",
          hookName: "Session Log",
          event: event.event,
          status: "failed",
          at: Date.now(),
          finishedAt: Date.now(),
          error: logRes.error,
        };
        writeAtomicJson(path.join(claimsDir, sanitizeClaimFilename(event.eventId, record.hookId)), record);
      }

      // Remove event file after draining (outcomes stay in hook-claims/ for inspection in Manage Hooks)
      try {
        fs.unlinkSync(filePath);
      } catch {
        // ignore if already removed by concurrent drainer
      }
      summary.eventsProcessed += 1;
    }

    pruneOldHookClaims(supportPath);
    return summary;
  } finally {
    release();
  }
}
