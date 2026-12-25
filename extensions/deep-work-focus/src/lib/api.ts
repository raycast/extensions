import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { isSessionActive, stateToPublicStatus } from "./clock.ts";
import { loadCatalog } from "./catalog.ts";
import { artFromPreferences, defaultConfig } from "./defaults.ts";
import {
  ensurePrivateDir,
  inspectSession,
  readFileNoFollow,
  sendControl,
  startSession,
  supportPaths,
  writeAtomicJson,
} from "./ipc.ts";
import type { ApiContext, Art, Config, ExtensionPreferences, Failure, Plan, ResultV1 } from "./types.ts";
import {
  combineEffectiveRules,
  findMissingCategoryIds,
  isValidUUID,
  isRecord,
  validateCallbackLaunchOptions,
  validateApiContext,
  validateResultV1,
  ValidationError,
} from "./validate.ts";

const API_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

type ApiCacheEntry = {
  v: 1;
  requestId: string;
  payloadHash: string;
  status: "pending" | "resolved" | "uncertain";
  at: number;
  result?: ResultV1;
};

export type ApiControlAdapter = {
  start: (plan: Plan) => ReturnType<typeof startSession>;
  control: (
    sessionId: string,
    op: { op: "pause" | "resume" | "complete" | "cancel" },
  ) => ReturnType<typeof sendControl>;
  deliverCallback?: (options: NonNullable<ApiContext["callbackLaunchOptions"]>, result: ResultV1) => Promise<void>;
};

function hashApiPayload(ctx: ApiContext): string {
  const canonical = {
    v: ctx.v,
    action: ctx.action,
    presetId: ctx.action === "start" ? (ctx.presetId ?? null) : null,
    config: ctx.action === "start" ? (ctx.config ?? null) : null,
  };
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

function pruneOldApiCache(cacheDir: string, now: number = Date.now()): void {
  if (!fs.existsSync(cacheDir)) return;
  for (const name of fs.readdirSync(cacheDir)) {
    if (!name.endsWith(".json")) continue;
    const p = path.join(cacheDir, name);
    try {
      const raw = readFileNoFollow(p);
      if (!raw) continue;
      const entry = JSON.parse(raw) as ApiCacheEntry;
      if (
        entry.v === 1 &&
        entry.requestId + ".json" === name &&
        entry.status === "resolved" &&
        now - entry.at > API_CACHE_TTL_MS
      ) {
        fs.unlinkSync(p);
      }
    } catch {
      // ignore
    }
  }
}

function tryCreateApiClaim(
  cachePath: string,
  requestId: string,
  payloadHash: string,
): { claimed: true; entry: ApiCacheEntry } | { claimed: false; existing: ApiCacheEntry | null } {
  const entry: ApiCacheEntry = {
    v: 1,
    requestId,
    payloadHash,
    status: "pending",
    at: Date.now(),
  };
  try {
    const fd = fs.openSync(
      cachePath,
      fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | (fs.constants.O_NOFOLLOW ?? 0),
      0o600,
    );
    try {
      fs.writeSync(fd, `${JSON.stringify(entry, null, 2)}\n`, undefined, "utf8");
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    return { claimed: true, entry };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EEXIST") {
      try {
        const raw = readFileNoFollow(cachePath);
        return { claimed: false, existing: raw ? (JSON.parse(raw) as ApiCacheEntry) : null };
      } catch {
        return { claimed: false, existing: null };
      }
    }
    throw err;
  }
}

async function resolveStartPlan(
  supportPath: string,
  prefs: ExtensionPreferences,
  ctx: Extract<ApiContext, { action: "start" }>,
): Promise<{ ok: true; plan: Plan } | { ok: false; error: Failure }> {
  const catalog = await loadCatalog(supportPath);
  let config: Config;
  let presetArt: Art | undefined;

  if (ctx.presetId !== undefined) {
    const preset = catalog.presets.find((p) => p.id === ctx.presetId);
    if (!preset) {
      return { ok: false, error: "invalid" };
    }
    config = preset.config;
    presetArt = preset.art;
  } else if (ctx.config !== undefined) {
    config = ctx.config;
  } else {
    config = defaultConfig();
  }

  const missing = findMissingCategoryIds(config.categoryIds, catalog.categories);
  if (missing.length > 0) {
    return { ok: false, error: "invalid" };
  }

  const plan: Plan = {
    config,
    effective: combineEffectiveRules(config, catalog.categories),
    art: artFromPreferences(prefs, presetArt),
  };
  return { ok: true, plan };
}

export async function handleApiRequest(
  rawContext: unknown,
  supportPath: string,
  prefs: ExtensionPreferences | (() => ExtensionPreferences),
  adapter?: Partial<ApiControlAdapter>,
): Promise<ResultV1> {
  const input = isRecord(rawContext) ? rawContext : {};
  const requestId = isValidUUID(input.requestId) ? input.requestId : "00000000-0000-4000-8000-000000000000";
  let callback: ApiContext["callbackLaunchOptions"];
  let result: ResultV1;
  try {
    if (input.callbackLaunchOptions !== undefined)
      callback = validateCallbackLaunchOptions(input.callbackLaunchOptions);
    const ctx = validateApiContext(input);
    result = validateResultV1(
      await resolveApiRequest(ctx, supportPath, typeof prefs === "function" ? prefs() : prefs, adapter),
    );
  } catch (error) {
    result = { v: 1, requestId, ok: false, error: error instanceof ValidationError ? "invalid" : "unavailable" };
  }
  // Use a single callback exit for validation, storage, replay and control outcomes.
  if (callback && adapter?.deliverCallback) {
    try {
      await adapter.deliverCallback(callback, result);
    } catch {
      /* Resolution is durable even if the consumer exits. */
    }
  }
  return result;
}

async function resolveApiRequest(
  ctx: ApiContext,
  supportPath: string,
  prefs: ExtensionPreferences,
  adapter?: Partial<ApiControlAdapter>,
): Promise<ResultV1> {
  const controlAdapter: ApiControlAdapter = {
    start: (plan) => startSession(supportPath, plan),
    control: (sessionId, op) => sendControl(supportPath, sessionId, op),
    deliverCallback: adapter?.deliverCallback,
    ...adapter,
  };

  const cacheDir = supportPaths(supportPath).apiCache;
  ensurePrivateDir(cacheDir);
  pruneOldApiCache(cacheDir);

  const payloadHash = hashApiPayload(ctx);
  const cachePath = path.join(cacheDir, `${ctx.requestId}.json`);
  const claim = tryCreateApiClaim(cachePath, ctx.requestId, payloadHash);

  if (!claim.claimed) {
    // Another command may still be publishing its exclusive claim or awaiting
    // the daemon. Wait for that result without repeating the operation.
    let existing = claim.existing;
    const deadline = performance.now() + 5_250;
    while (!existing || existing.status === "pending") {
      if (existing && existing.payloadHash !== payloadHash) break;
      if (performance.now() >= deadline) return { v: 1, requestId: ctx.requestId, ok: false, error: "unavailable" };
      await new Promise((resolve) => setTimeout(resolve, 50));
      const raw = readFileNoFollow(cachePath);
      existing = raw ? (JSON.parse(raw) as ApiCacheEntry) : null;
    }
    if (existing.v !== 1 || existing.requestId !== ctx.requestId || existing.payloadHash !== payloadHash) {
      return { v: 1, requestId: ctx.requestId, ok: false, error: "invalid" };
    }
    if (existing.status === "resolved" && existing.result?.requestId === ctx.requestId) return existing.result;
    return { v: 1, requestId: ctx.requestId, ok: false, error: "unavailable" };
  }

  const execute = async (): Promise<{ result: ResultV1; uncertain: boolean }> => {
    const snap = inspectSession(supportPath);

    if (ctx.action === "status") {
      return {
        result: { v: 1, requestId: ctx.requestId, ok: true, status: stateToPublicStatus(snap.state) },
        uncertain: false,
      };
    }

    if (ctx.action === "start") {
      if (snap.active) {
        return { result: { v: 1, requestId: ctx.requestId, ok: false, error: "busy" }, uncertain: false };
      }
      const planRes = await resolveStartPlan(supportPath, prefs, ctx);
      if (!planRes.ok) {
        return { result: { v: 1, requestId: ctx.requestId, ok: false, error: planRes.error }, uncertain: false };
      }
      const outcome = await controlAdapter.start(planRes.plan);
      return mapControlOutcome(ctx.requestId, outcome);
    }

    if (ctx.action === "toggle") {
      if (snap.active && snap.state) {
        if (!snap.healthy) {
          return { result: { v: 1, requestId: ctx.requestId, ok: false, error: "unavailable" }, uncertain: false };
        }
        const outcome = await controlAdapter.control(snap.state.id, { op: "complete" });
        return mapControlOutcome(ctx.requestId, outcome);
      }
      // Start with last accepted configuration (or default on first use)
      const catalog = await loadCatalog(supportPath);
      const lastConfig = snap.state?.plan.config ?? defaultConfig();
      const missing = findMissingCategoryIds(lastConfig.categoryIds, catalog.categories);
      if (missing.length > 0) {
        return { result: { v: 1, requestId: ctx.requestId, ok: false, error: "invalid" }, uncertain: false };
      }
      const plan: Plan = {
        config: lastConfig,
        effective: combineEffectiveRules(lastConfig, catalog.categories),
        art: artFromPreferences(prefs, snap.state?.plan.art),
      };
      const outcome = await controlAdapter.start(plan);
      return mapControlOutcome(ctx.requestId, outcome);
    }

    // stop | complete | cancel | pause | resume
    if (!isSessionActive(snap.state)) {
      return { result: { v: 1, requestId: ctx.requestId, ok: false, error: "idle" }, uncertain: false };
    }
    if (!snap.healthy) {
      return { result: { v: 1, requestId: ctx.requestId, ok: false, error: "unavailable" }, uncertain: false };
    }

    const op = ctx.action === "stop" ? "complete" : ctx.action;
    const outcome = await controlAdapter.control(snap.state.id, { op });
    return mapControlOutcome(ctx.requestId, outcome);
  };

  let execution: { result: ResultV1; uncertain: boolean };
  try {
    execution = await execute();
  } catch {
    execution = {
      result: { v: 1, requestId: ctx.requestId, ok: false, error: "unavailable" },
      uncertain: true,
    };
  }

  const finalEntry: ApiCacheEntry = {
    ...claim.entry,
    status: execution.uncertain ? "uncertain" : "resolved",
    at: Date.now(),
    ...(execution.uncertain ? {} : { result: execution.result }),
  };
  writeAtomicJson(cachePath, finalEntry);

  return execution.result;
}

function mapControlOutcome(
  requestId: string,
  outcome: Awaited<ReturnType<typeof sendControl>>,
): { result: ResultV1; uncertain: boolean } {
  if (outcome.status === "acked") {
    if (outcome.ack.ok) {
      return {
        result: {
          v: 1,
          requestId,
          ok: true,
          status: stateToPublicStatus(outcome.ack.state),
        },
        uncertain: false,
      };
    }
    return {
      result: { v: 1, requestId, ok: false, error: outcome.ack.error },
      uncertain: false,
    };
  }
  if (outcome.status === "spawn_error") {
    return {
      result: { v: 1, requestId, ok: false, error: "unavailable" },
      uncertain: false,
    };
  }
  // Timeout is an uncertain outcome
  return {
    result: { v: 1, requestId, ok: false, error: "unavailable" },
    uncertain: true,
  };
}
