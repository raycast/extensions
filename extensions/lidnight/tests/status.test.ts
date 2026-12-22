import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import {
  englishWindowName,
  formatMenuBarTitle,
  isLidnightInstalled,
  lowestRemainingLimit,
  parseStatusJson,
  readLidnightStatus,
} from "../src/status.ts";
import {
  APP_TAGLINE,
  DOWNLOAD_URL,
  KEEP_AWAKE_PRESETS,
  STOP_URL,
  buildStartUrl,
} from "../src/urls.ts";

const EXT_ROOT = existsSync(join(process.cwd(), "package.json"))
  ? resolve(process.cwd())
  : resolve(process.cwd(), "integrations", "raycast");

test("window names written in Korean or Japanese are shown in English", () => {
  for (const [raw, want] of [
    ["주간", "Weekly"], ["Fable 주간", "Fable Weekly"], ["Gemini 5시간", "Gemini 5-hour"], ["월간", "Monthly"], ["크레딧", "Credits"],
    ["週間", "Weekly"], ["5時間", "5-hour"], ["月間", "Monthly"], ["クレジット", "Credits"], ["Weekly", "Weekly"],
    ["월 한도", "Monthly"], ["사용 금액", "Spend"], ["90분", "90-min"],
  ]) assert.equal(englishWindowName(raw), want);
});

test("missing status.json returns kind=missing without throwing", () => {
  const dir = mkdtempSync(join(tmpdir(), "lidnight-rc-missing-"));
  try {
    const res = readLidnightStatus({ statusPath: join(dir, "status.json") });
    assert.equal(res.kind, "missing");
    assert.deepEqual(res.limits, []);
    assert.equal(formatMenuBarTitle(res), "Lidnight");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("corrupt or non-object status.json returns kind=corrupt", () => {
  const broken = parseStatusJson("{not valid json");
  assert.equal(broken.kind, "corrupt");
  assert.ok(broken.errorMessage);
  assert.equal(formatMenuBarTitle(broken), "Lidnight");

  const arrayRoot = parseStatusJson("[]");
  assert.equal(arrayRoot.kind, "corrupt");

  const dir = mkdtempSync(join(tmpdir(), "lidnight-rc-corrupt-"));
  try {
    const p = join(dir, "status.json");
    writeFileSync(p, "{\"active\": true", "utf8");
    const res = readLidnightStatus({ statusPath: p });
    assert.equal(res.kind, "corrupt");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("empty limits returns kind=empty and preserves active status", () => {
  const res = parseStatusJson(
    JSON.stringify({
      active: true,
      status: "Keeping awake",
      version: "1.12.0",
      claudeLimits: [],
      codexLimits: [],
    })
  );
  assert.equal(res.kind, "empty");
  assert.equal(res.active, true);
  assert.deepEqual(res.limits, []);
  assert.equal(formatMenuBarTitle(res), "Lidnight");
});

test("parses all 4 providers (claude, codex, antigravity, kiro) with remaining % and reset times", () => {
  const now = new Date("2026-12-22T12:00:00Z");
  const payload = {
    active: true,
    version: "1.12.0",
    claudeLimits: [
      {
        state: "fresh",
        needsRefresh: false,
        stale: false,
        usedPercent: 32,
        lastUsedPercent: 32,
        observedAt: "2026-12-22T11:55:00Z",
        resetsAt: "2026-12-22T14:15:00Z",
        window: "5시간",
      },
    ],
    codexLimits: [
      {
        state: "fresh",
        needsRefresh: false,
        stale: false,
        usedPercent: 82,
        lastUsedPercent: 82,
        observedAt: "2026-12-22T11:58:00Z",
        resetsAt: "2026-12-22T15:00:00Z",
        window: "5-hour",
      },
    ],
    antigravityLimits: [
      {
        state: "fresh",
        needsRefresh: false,
        stale: false,
        usedPercent: 40,
        lastUsedPercent: 40,
        observedAt: "2026-12-22T11:50:00Z",
        resetsAt: "2026-12-25T12:00:00Z",
        window: "Weekly",
      },
    ],
    kiroLimits: [
      {
        state: "fresh",
        needsRefresh: false,
        stale: false,
        usedPercent: 55,
        lastUsedPercent: 55,
        observedAt: "2026-12-22T11:52:00Z",
        resetsAt: null,
        window: "Credits",
      },
    ],
  };

  const res = parseStatusJson(JSON.stringify(payload), now);
  assert.equal(res.kind, "ok");
  assert.equal(res.limits.length, 4);

  const claude = res.limits.find((l) => l.provider === "claude")!;
  assert.equal(claude.window, "5-hour");
  assert.equal(claude.remainingPercent, 68);
  assert.equal(claude.isStale, false);
  assert.equal(claude.staleText, null);
  assert.equal(claude.resetText, "Resets in 2h 15m");

  const kiro = res.limits.find((l) => l.provider === "kiro")!;
  assert.equal(kiro.remainingPercent, 45);
  assert.equal(kiro.resetText, "Reset time unknown");

  const lowest = lowestRemainingLimit(res.limits);
  assert.equal(lowest?.provider, "codex");
  assert.equal(lowest?.remainingPercent, 18);
  assert.equal(formatMenuBarTitle(res), "Codex 18%");
});

test("stale and resetPending readings expose textual staleness and reset markers", () => {
  const now = new Date("2026-12-22T12:00:00Z");
  const payload = {
    claudeLimits: [
      {
        state: "stale",
        needsRefresh: true,
        stale: true,
        usedPercent: null,
        lastUsedPercent: 74,
        observedAt: "2026-12-22T11:15:00Z",
        resetsAt: "2026-12-22T16:00:00Z",
        window: "Sonnet 주간",
      },
      {
        state: "resetPending",
        needsRefresh: true,
        stale: false,
        usedPercent: null,
        lastUsedPercent: 90,
        observedAt: "2026-12-22T09:00:00Z",
        resetsAt: "2026-12-22T11:30:00Z",
        window: "5-hour",
      },
    ],
    codexLimits: [
      {
        // Even if stale flag is omitted, observedAt > 20m ago is marked stale
        state: "fresh",
        usedPercent: 60,
        lastUsedPercent: 60,
        observedAt: "2026-12-22T11:25:00Z",
        resetsAt: "2026-12-22T18:00:00Z",
        window: "Weekly",
      },
    ],
  };

  const res = parseStatusJson(JSON.stringify(payload), now);
  assert.equal(res.kind, "ok");

  const staleClaude = res.limits[0];
  assert.equal(staleClaude.isStale, true);
  assert.equal(staleClaude.remainingPercent, 26);
  assert.equal(staleClaude.staleText, "Stale · 45m ago");
  assert.equal(staleClaude.resetText, "Resets in 4h");
  assert.match(staleClaude.detailText, /Stale · 45m ago/);

  const resetClaude = res.limits[1];
  assert.equal(resetClaude.isResetPending, true);
  assert.equal(resetClaude.usedPercent, null);
  assert.equal(resetClaude.remainingPercent, null);
  assert.equal(resetClaude.resetText, "Reset (waiting for a new reading)");

  const oldObservedCodex = res.limits[2];
  assert.equal(oldObservedCodex.isStale, true);
  assert.equal(oldObservedCodex.staleText, "Stale · 35m ago");

  // When only stale readings have remainingPercent, menu bar marks (stale)
  assert.equal(formatMenuBarTitle(res), "Claude 26% (stale)");
});

test("provider-specific freshness thresholds keep Antigravity (60m) and Kiro (120m) fresh within window", () => {
  const now = new Date("2026-12-22T12:00:00Z");
  const payload = {
    claudeLimits: [
      {
        state: "fresh",
        usedPercent: 50,
        lastUsedPercent: 50,
        observedAt: "2026-12-22T11:35:00Z", // 25m ago (> 20m -> stale)
        resetsAt: "2026-12-22T16:00:00Z",
        window: "5-hour",
      },
    ],
    antigravityLimits: [
      {
        state: "fresh",
        usedPercent: 70,
        lastUsedPercent: 70,
        observedAt: "2026-12-22T11:20:00Z", // 40m ago (<= 60m -> fresh)
        resetsAt: "2026-12-25T12:00:00Z",
        window: "Weekly",
      },
    ],
    kiroLimits: [
      {
        state: "fresh",
        usedPercent: 80,
        lastUsedPercent: 80,
        observedAt: "2026-12-22T10:30:00Z", // 90m ago (<= 120m -> fresh)
        resetsAt: "2026-12-26T12:00:00Z",
        window: "Credits",
      },
    ],
  };

  const res = parseStatusJson(JSON.stringify(payload), now);
  const claude = res.limits.find((l) => l.provider === "claude")!;
  const antigravity = res.limits.find((l) => l.provider === "antigravity")!;
  const kiro = res.limits.find((l) => l.provider === "kiro")!;

  assert.equal(claude.isStale, true);
  assert.equal(antigravity.isStale, false);
  assert.equal(antigravity.staleText, null);
  assert.equal(kiro.isStale, false);
  assert.equal(kiro.staleText, null);

  // Fresh pool includes Antigravity (30%) and Kiro (20%), selecting Kiro 20% without (stale)
  const lowest = lowestRemainingLimit(res.limits);
  assert.equal(lowest?.provider, "kiro");
  assert.equal(lowest?.isStale, false);
  assert.equal(formatMenuBarTitle(res), "Kiro 20%");

  // Exceeding provider-specific thresholds marks Antigravity (>60m) and Kiro (>120m) stale
  const expiredPayload = {
    antigravityLimits: [
      {
        state: "fresh",
        usedPercent: 70,
        lastUsedPercent: 70,
        observedAt: "2026-12-22T10:55:00Z", // 65m ago (> 60m -> stale)
        resetsAt: "2026-12-25T12:00:00Z",
        window: "Weekly",
      },
    ],
    kiroLimits: [
      {
        state: "fresh",
        usedPercent: 80,
        lastUsedPercent: 80,
        observedAt: "2026-12-22T09:55:00Z", // 125m ago (> 120m -> stale)
        resetsAt: "2026-12-26T12:00:00Z",
        window: "Credits",
      },
    ],
  };

  const expiredRes = parseStatusJson(JSON.stringify(expiredPayload), now);
  const expiredAg = expiredRes.limits.find((l) => l.provider === "antigravity")!;
  const expiredKiro = expiredRes.limits.find((l) => l.provider === "kiro")!;
  assert.equal(expiredAg.isStale, true);
  assert.equal(expiredAg.staleText, "Stale · 1h 5m ago");
  assert.equal(expiredKiro.isStale, true);
  assert.equal(expiredKiro.staleText, "Stale · 2h 5m ago");
  assert.equal(formatMenuBarTitle(expiredRes), "Kiro 20% (stale)");
});

test("URL builders and missing-app metadata match Lidnight contract", () => {
  assert.equal(buildStartUrl("30m"), "lidnight://start?mode=timer&minutes=30");
  assert.equal(buildStartUrl("1h"), "lidnight://start?mode=timer&minutes=60");
  assert.equal(buildStartUrl("auto"), "lidnight://start?mode=auto");
  assert.equal(STOP_URL, "lidnight://stop");
  assert.equal(DOWNLOAD_URL, "https://lidnight.app/en/?from=raycast");
  assert.equal(KEEP_AWAKE_PRESETS.length, 3);
  assert.ok(APP_TAGLINE.length >= 20);
  assert.equal(isLidnightInstalled(["/nonexistent/Lidnight.app"]), false);
});

test("Raycast Store guidelines: manifest, changelog, MIT license, 512x512 icon, zero analytics", () => {
  const pkg = JSON.parse(readFileSync(join(EXT_ROOT, "package.json"), "utf8"));
  assert.equal(pkg.name, "lidnight");
  assert.equal(pkg.title, "Lidnight");
  assert.equal(pkg.author, "dawon_lee");
  assert.equal(pkg.license, "MIT");
  assert.ok(
    pkg.description.length >= 50 && pkg.description.length <= 155,
    `description length ${pkg.description.length} must be 50..155`
  );
  assert.deepEqual(
    pkg.commands.map((c: { name: string }) => c.name),
    ["view-ai-limits", "start-keep-awake", "stop-keep-awake", "menu-bar-limits"]
  );
  // No analytics packages in dependencies or devDependencies
  const allDeps = [
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.devDependencies ?? {}),
  ].join(" ");
  assert.doesNotMatch(
    allDeps,
    /posthog|amplitude|mixpanel|segment|sentry|plausible|analytics|telemetry/i
  );

  // CHANGELOG.md contains {PR_MERGE_DATE}
  const changelog = readFileSync(join(EXT_ROOT, "CHANGELOG.md"), "utf8");
  assert.match(changelog, /\{PR_MERGE_DATE\}/);

  // LICENSE is MIT
  const license = readFileSync(join(EXT_ROOT, "LICENSE"), "utf8");
  assert.match(license, /MIT License/);

  // Icon is a 512x512 PNG (IHDR width/height at bytes 16..24)
  const iconBuf = readFileSync(join(EXT_ROOT, "assets", pkg.icon));
  assert.equal(iconBuf.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(iconBuf.readUInt32BE(16), 512);
  assert.equal(iconBuf.readUInt32BE(20), 512);
});
