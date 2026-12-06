import { exec } from "../lib/exec";
import { checkSite, isPrivateTarget, normalizeHost, PrivateAddressError, siteVerdict } from "../lib/site";
import { buildSiteModel } from "../lib/site-model";
import { aiColor } from "../lib/ai-check";

type Input = {
  /** The website that won't load, e.g. "example.com" or a full URL. */
  site: string;
};

/** Checks why one website won't load: DNS from three resolvers, HTTP status, connections, MTU, provider. No public IP. */
export default async function tool(input: Input) {
  // The AI may pass anything: only a string, and only a public website (never this Mac or the local network).
  const host = typeof input?.site === "string" ? normalizeHost(input.site) : null;
  if (host && isPrivateTarget(host)) return { error: `"${host}" is a local address; check public websites only.` };
  if (!host) return { error: `"${input.site}" is not a website name.` };
  // Every DNS answer must be public too (a public name can point into the local network), and the request goes
  // only to the address that was checked, without following redirects.
  let report;
  try {
    report = await checkSite(exec, host, undefined, { publicOnly: true });
  } catch (error) {
    if (error instanceof PrivateAddressError)
      return { error: `"${host}" points to a local address; check public websites only.` };
    throw error;
  }
  const v = siteVerdict(report);
  const model = buildSiteModel(report);
  return {
    site: host,
    verdict: { state: v.state, color: aiColor(v.tone), headline: v.headline, meaning: v.meaning, steps: v.steps },
    // The public IP stays out of what the AI sees.
    checks: model.items
      .filter((i) => i.id !== "site-ip")
      .map((i) => ({ name: i.title.trim(), value: i.value, color: aiColor(i.tone) })),
    dns: report.dns,
    http: { status: report.http.status, timedOut: report.http.timedOut, controlSiteStatus: report.control.status },
  };
}
