/**
 * Where Antigravity usage comes from, best first: the `agy usage` CLI, the running language server, and
 * Google's quota API with the CLI's stored sign-in.
 */
import { type AgyUsageRun, agyUsageToQuotaSummary, classifyAgyOutput, runAgyUsage } from "./cli.ts";
import { fetchAntigravityIdentity, fetchAntigravityOauthUsage } from "./oauth.ts";
import {
  parseAntigravityCommandModelConfigsResponse as parseModelConfigs,
  parseAntigravityQuotaSummaryResponse as parseQuotaSummary,
  parseAntigravityUserStatusResponse as parseUserStatus,
} from "./parser.ts";
import { AntigravityProbeError, fetchAntigravityRawStatus } from "./probe.ts";
import type { AntigravityProbeResult as ProbeReply, AntigravityProbeSource, ProbeErrorCode } from "./probe.ts";
import type { AntigravityError, AntigravityIdentity, AntigravityUsage } from "./types.ts";

type UsageResult = {
  usage: AntigravityUsage | null;
  error: AntigravityError | null;
  /** Set on the CLI's own report: it can only be about the account signed in there. */
  accountVerified?: boolean;
};
type ProbeFetcher = (preferredSource?: AntigravityProbeSource) => Promise<ProbeReply>;
type OauthFetcher = () => Promise<UsageResult | null>;

const CLI_UNREADABLE: AntigravityError = {
  type: "unknown",
  message: "The Antigravity CLI couldn't read usage. Run `agy usage` to see why.",
};

/** A probe reply as usage, read the way its source calls for. */
function usageFromProbe(reply: ProbeReply): UsageResult {
  return reply.source === "GetUserStatus"
    ? parseUserStatus(reply.payload, reply.quotaSummaryPayload)
    : parseModelConfigs(reply.payload);
}

/**
 * A GetUserStatus reply that couldn't be parsed may still hold model configs; failing that, ask the server
 * for GetCommandModelConfigs. If that request fails, the original parse result stands.
 */
async function recoverFromUnreadableStatus(
  reply: ProbeReply,
  attempt: UsageResult,
  fetchRawStatus: ProbeFetcher,
): Promise<UsageResult> {
  const samePayload = parseModelConfigs(reply.payload);
  if (!samePayload.error) return samePayload;
  return fetchRawStatus("GetCommandModelConfigs").then(usageFromProbe, () => attempt);
}

/** The language server's usage. Throws whatever the probe threw. */
async function usageFromLanguageServer(fetchRawStatus: ProbeFetcher): Promise<UsageResult> {
  const reply = await fetchRawStatus();
  const result = usageFromProbe(reply);
  const unreadableStatus = reply.source === "GetUserStatus" && result.error?.type === "parse_error";
  return unreadableStatus ? recoverFromUnreadableStatus(reply, result, fetchRawStatus) : result;
}

/** No language server to ask (not running, or no CSRF token): Google's quota API may still answer. */
function languageServerUnavailable(error: unknown): boolean {
  return error instanceof AntigravityProbeError && ["not_running", "missing_csrf"].includes(error.code);
}

/**
 * Usage from the running language server, or from Google with the stored sign-in when there's no server.
 * When neither gives usage, the probe's error is the one shown.
 */
export async function fetchAntigravityUsage(
  probe: ProbeFetcher = fetchAntigravityRawStatus,
  usageFromGoogle: OauthFetcher = fetchAntigravityOauthUsage,
): Promise<UsageResult> {
  try {
    return await usageFromLanguageServer(probe);
  } catch (probeError) {
    if (languageServerUnavailable(probeError)) {
      const fromGoogle = await usageFromGoogle().catch(() => null);
      if (fromGoogle) return fromGoogle;
    }
    return { usage: null, error: mapAntigravityError(probeError) };
  }
}

/**
 * Prefers the Antigravity CLI's report, which includes the Gemini quotas, and takes the account
 * email and plan from `loadIdentity` (the Google sign-in; the hook caches it hourly). Falls back to
 * the language server and quota API; when those fail too, an explicit retry deadline takes precedence over CLI diagnostics.
 */
export async function fetchAntigravityUsageWithCli(
  runCli: () => Promise<AgyUsageRun> = runAgyUsage,
  loadIdentity: () => Promise<AntigravityIdentity | null> = fetchAntigravityIdentity,
  fallback: () => Promise<UsageResult> = () => fetchAntigravityUsage(),
): Promise<UsageResult> {
  const cli = await runCli().catch((): AgyUsageRun => ({
    stdout: null,
    error: { type: "unknown", message: "Couldn't run the Antigravity CLI." },
  }));

  let cliFailure = cli.error;
  if (cli.stdout !== null) {
    const summary = agyUsageToQuotaSummary(cli.stdout);
    if (!summary) {
      cliFailure = classifyAgyOutput(cli.stdout) ?? CLI_UNREADABLE;
    } else {
      const identity = await loadIdentity().catch(() => null);
      const fromCli = parseQuotaSummary(summary, identity ?? undefined);
      if (fromCli.usage) return { ...fromCli, accountVerified: true };
      cliFailure = fromCli.error;
    }
  }

  const other = await fallback();
  if (other.usage || other.error?.retryAt || !cliFailure) return other;
  return { usage: null, error: cliFailure };
}

/**
 * What the card says for each probe failure (its error type is the probe's code); `detail` is the probe's
 * own message.
 */
const PROBE_MESSAGES: Record<ProbeErrorCode, (detail: string) => string> = {
  not_running: () => "Antigravity isn't running. Open it, then refresh.",
  missing_csrf: () => "Couldn't connect to Antigravity. Restart it, then refresh.",
  port_detection_failed: (detail) => `Couldn't find Antigravity's local port: ${detail}`,
  api_error: (detail) => `Antigravity API error: ${detail}`,
  parse_error: (detail) => detail,
  network_error: (detail) => detail,
};

/** Any failure from the probe (or elsewhere) as an error for the card. */
export function mapAntigravityError(thrown: unknown): AntigravityError {
  if (thrown instanceof AntigravityProbeError) {
    const describe = PROBE_MESSAGES[thrown.code];
    return describe
      ? { type: thrown.code, message: describe(thrown.message) }
      : { type: "unknown", message: thrown.message };
  }
  const message = "Couldn't load Antigravity usage.";
  return { type: "unknown", message };
}
