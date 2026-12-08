import { LocalStorage } from "@raycast/api";
import { WbError, type WbErrorCode, formatDurationSec, redactSecrets } from "./format";

const COOLDOWN_STORAGE_KEY = "wildberries-cooldown-v1";

export type WbCooldownScope = "wbaas" | "auth" | "rate_limit";

export interface CooldownState {
  until: number;
  scope: WbCooldownScope;
  code: WbErrorCode;
  message: string;
  sourceFp?: string;
  transportSummary?: string;
  cookieSourceLabel?: string;
  triggeredAt: string;
}

export interface CooldownStatus {
  active: boolean;
  remainingSec: number;
  untilIso?: string;
  scope?: WbCooldownScope;
  code?: WbErrorCode;
  message?: string;
  sourceFp?: string;
  transportSummary?: string;
  cookieSourceLabel?: string;
}

export interface CooldownCheckContext {
  sourceFp?: string;
  transportSummary?: string;
  cookieSourceLabel?: string;
  scopes?: readonly WbCooldownScope[];
}

export const ANTIBOT_RECOVERY_HINT =
  "Install wreq-js (`npm install -g wreq-js`) or impit (`npm install -g impit`) for browser TLS fingerprinting, open https://www.wildberries.ru/ in a desktop browser (same IP and User-Agent) to refresh x_wbaas_token, copy fresh cookies, and run Import Cookies from Clipboard.";

export async function getCooldownState(): Promise<CooldownState | null> {
  try {
    const raw = await LocalStorage.getItem<string>(COOLDOWN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CooldownState>;
    if (!parsed || typeof parsed.until !== "number" || !Number.isFinite(parsed.until)) {
      await LocalStorage.removeItem(COOLDOWN_STORAGE_KEY);
      return null;
    }
    if (parsed.until <= Date.now()) {
      await LocalStorage.removeItem(COOLDOWN_STORAGE_KEY);
      return null;
    }
    const scope: WbCooldownScope =
      parsed.scope === "auth" || parsed.scope === "rate_limit" || parsed.scope === "wbaas" ? parsed.scope : "wbaas";
    return {
      until: parsed.until,
      scope,
      code: (parsed.code as WbErrorCode) || "ANTIBOT_BLOCKED",
      message: redactSecrets(
        typeof parsed.message === "string" ? parsed.message : "Wildberries anti-bot challenge triggered.",
      ),
      ...(typeof parsed.sourceFp === "string" ? { sourceFp: parsed.sourceFp } : {}),
      ...(typeof parsed.transportSummary === "string" && parsed.transportSummary
        ? { transportSummary: parsed.transportSummary }
        : {}),
      ...(typeof parsed.cookieSourceLabel === "string" && parsed.cookieSourceLabel
        ? { cookieSourceLabel: parsed.cookieSourceLabel }
        : {}),
      triggeredAt: typeof parsed.triggeredAt === "string" ? parsed.triggeredAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function getCooldownStatus(): Promise<CooldownStatus> {
  const state = await getCooldownState();
  if (!state) {
    return { active: false, remainingSec: 0 };
  }
  const remainingSec = Math.max(1, Math.ceil((state.until - Date.now()) / 1000));
  return {
    active: true,
    remainingSec,
    untilIso: new Date(state.until).toISOString(),
    scope: state.scope,
    code: state.code,
    message: state.message,
    ...(state.sourceFp !== undefined ? { sourceFp: state.sourceFp } : {}),
    ...(state.transportSummary ? { transportSummary: state.transportSummary } : {}),
    ...(state.cookieSourceLabel ? { cookieSourceLabel: state.cookieSourceLabel } : {}),
  };
}

export async function setCooldownState(params: {
  cooldownMs: number;
  scope: WbCooldownScope;
  code: WbErrorCode;
  message: string;
  sourceFp?: string;
  transportSummary?: string;
  cookieSourceLabel?: string;
}): Promise<CooldownState> {
  const rawMs = Number.isFinite(params.cooldownMs) ? params.cooldownMs : 5 * 60_000;
  const clampedMs = Math.max(30_000, Math.min(rawMs, 10 * 60_000));
  const state: CooldownState = {
    until: Date.now() + clampedMs,
    scope: params.scope,
    code: params.code,
    message: redactSecrets(params.message),
    ...(params.sourceFp !== undefined ? { sourceFp: params.sourceFp } : {}),
    ...(params.transportSummary ? { transportSummary: params.transportSummary } : {}),
    ...(params.cookieSourceLabel ? { cookieSourceLabel: params.cookieSourceLabel } : {}),
    triggeredAt: new Date().toISOString(),
  };
  try {
    await LocalStorage.setItem(COOLDOWN_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
  return state;
}

export async function clearCooldownState(): Promise<void> {
  try {
    await LocalStorage.removeItem(COOLDOWN_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Short-circuits requests when a cross-command cooldown is active for an applicable scope
 * and the same cookie source (`sourceFp`). Automatically clears stale cooldowns whenever
 * `sourceFp` changes (for ANY cookie source).
 */
export async function assertNoActiveCooldown(url?: string, ctx?: CooldownCheckContext): Promise<void> {
  const status = await getCooldownStatus();
  if (!status.active) return;

  if (status.sourceFp !== undefined && ctx?.sourceFp !== undefined && status.sourceFp !== ctx.sourceFp) {
    await clearCooldownState();
    return;
  }

  if (ctx?.scopes && ctx.scopes.length > 0 && status.scope && !ctx.scopes.includes(status.scope)) {
    return;
  }

  const transportText = ctx?.transportSummary || status.transportSummary;
  const cookiesText = ctx?.cookieSourceLabel || status.cookieSourceLabel;
  const diagParts = [
    transportText ? `Transport: ${transportText}` : "",
    cookiesText ? `Cookies: ${cookiesText}` : "",
  ].filter(Boolean);
  const diagSuffix = diagParts.length > 0 ? ` [${diagParts.join(" · ")}]` : "";

  throw new WbError(
    `Wildberries ${status.scope === "auth" ? "authentication" : status.scope === "rate_limit" ? "rate-limit" : "anti-bot"} cooldown is active (${formatDurationSec(status.remainingSec)} remaining${status.code ? `, triggered by ${status.code}` : ""}); request skipped to avoid escalating the block.${diagSuffix}`,
    {
      code: "COOLDOWN_ACTIVE",
      url,
      hint: ANTIBOT_RECOVERY_HINT,
      details: {
        cooldown_until: status.untilIso,
        cooldown_remaining_sec: status.remainingSec,
        ...(status.scope ? { scope: status.scope } : {}),
        ...(status.code ? { last_block_code: status.code } : {}),
        ...(transportText ? { transport: transportText } : {}),
        ...(cookiesText ? { cookie_source: cookiesText } : {}),
      },
    },
  );
}
