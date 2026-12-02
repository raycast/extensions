import { factsImages, makeItem, metaFacts, mtuValue, type ChartWriter, type Item, mdText } from "./model";
import { DEVTOOLS_STEP, RESTART_ROUTER } from "./copy";
import { appDisplayName } from "./parse/lsof";
import {
  listRowsSvgs,
  problem,
  verdictCard,
  type ListRowSpec,
  type NodeKind,
  type PathHighlight,
  type PathNode,
} from "./visual";
import { isRedirect, siteVerdict, type SiteReport } from "./site";
import { rateAppConnections, rateMtu } from "./thresholds";

const noChart: ChartWriter = () => "";

export interface SiteModel {
  verdict: Item;
  items: Item[];
}

/** The site gave no HTTP answer at all. */
const http0 = (r: SiteReport) => r.http.status === null;

/** Every address (the facts card wraps a long list; nothing is cut). */
function allOf(list: string[]): string {
  return list.length ? list.join(", ") : "no answer";
}

export function buildSiteModel(r: SiteReport, chart: ChartWriter = noChart): SiteModel {
  const v = siteVerdict(r);
  const mk = (i: Parameters<typeof makeItem>[0]) => makeItem(i);
  const c = r.connections;
  const noAddress = !r.dns.system.length && !r.dns.google.length && !r.dns.cloudflare.length && !r.http.remoteIp;
  // Nothing at all answered (offline, or a full connection table with no resolver either): DNS said nothing about
  // this site, so it is not checked, never "name not found".
  const dnsSilent = v.state === "offline" || (v.state === "table-full" && noAddress);
  // Your DNS gave no usable address: the site was never asked, so its answer is not checked either.
  const httpNotChecked =
    http0(r) && (noAddress || r.dns.finding === "only-system-fails" || r.dns.finding === "blocked");
  const dnsValue = {
    same: "Same answer everywhere",
    cdn: "Different, normal for big sites",
    different: "Different answers",
    local: "Local address",
    blocked: "Blocked by your DNS",
    // Offline, DNS wasn't a real check of this site: "–" (not checked), like every other unmeasured value.
    "not-found": dnsSilent ? "–" : "Name not found",
    "only-system-fails": "Your DNS has no answer",
    unconfirmed: "Only your DNS answered",
  }[r.dns.finding];
  const http = r.http;
  const httpValue = http.status
    ? `HTTP ${http.status}${isRedirect(http.status) ? ", redirect" : ""}`
    : http.timedOut
      ? "Timeout"
      : http.error === "tls"
        ? "Certificate error"
        : http.error === "refused"
          ? "Refused"
          : "No answer";
  const controlWorks = r.control.status !== null && r.control.status < 400;
  const items: Item[] = [
    mk({
      id: "site-dns",
      title: "1. DNS",
      value: dnsValue,
      // Offline, DNS said nothing about this site: not measured, not "name not found".
      tone: dnsSilent ? "grey" : r.dns.tone,
      icon: "dns",
      explain: {
        what: `The address of ${r.host} from your DNS, from Google (8.8.8.8) and from Cloudflare (1.1.1.1). Big sites can give different addresses per resolver; answers with nothing in common are suspicious.`,
        why: {
          same: "",
          cdn: "Your DNS gives other addresses than Google and Cloudflare, and the site loads over HTTPS: big sites hand out different servers per resolver.",
          different: "Your DNS gives addresses that Google and Cloudflare don't, and the site doesn't load.",
          local:
            "Your DNS gives a local (private) address where Google and Cloudflare give public ones: a company or VPN intranet, or a local override.",
          blocked: "Your DNS answers with a blocking address (0.0.0.0 or a local one).",
          "not-found": "No resolver knows this name: check the spelling.",
          "only-system-fails": "Google and Cloudflare know the site, your DNS doesn't answer.",
          unconfirmed: "Google and Cloudflare didn't answer, so your DNS's answer can't be compared.",
        }[r.dns.finding],
        cause:
          r.dns.finding === "blocked" || r.dns.finding === "different"
            ? "A DNS filter (parental control, ad blocker, company network) or a DNS server on this network that answers differently."
            : r.dns.finding === "only-system-fails"
              ? "Your DNS server (often the router) has trouble with this name."
              : undefined,
        steps: [
          ...(r.dns.finding === "not-found"
            ? [
                "Check the spelling of the address.",
                "Try the site again later: a new or expired name can take a while.",
              ]
            : [
                "Compare resolvers (Compare and Switch DNS) and use the one that answers correctly.",
                "Flush the DNS cache.",
                "Try the site again.",
              ]),
        ],
        // A name no resolver knows is a typo or a dead domain: switching DNS can't fix that.
        fixes: r.dns.finding === "not-found" ? [] : ["switch-dns-fastest", "flush-dns"],
      },
      metadata: [
        { label: "Your DNS", text: allOf(r.dns.system) },
        { label: "Google", text: allOf(r.dns.google) },
        { label: "Cloudflare", text: allOf(r.dns.cloudflare) },
      ],
    }),
    mk({
      id: "site-http",
      title: "2. Website Answer",
      // No address at all (name not found, offline): the site was never asked, so the answer is not checked.
      value: httpNotChecked ? "–" : httpValue,
      tone: httpNotChecked ? "grey" : http.tone,
      icon: "globe",
      explain: {
        what: `What ${r.host} answered when this Mac asked for its home page (with a 10-second limit).${controlWorks ? " A control site (apple.com) loads fine." : ""}`,
        why:
          http.status === 403
            ? `403 Forbidden: ${r.host} refused this check's request${controlWorks ? ", while other sites work" : ""}. Confirm in your browser and on mobile data.`
            : http.status === 429
              ? "429 Too Many Requests: the site rate-limits your IP address."
              : http.status === null
                ? http.timedOut
                  ? "No answer within 10 seconds."
                  : noAddress
                    ? "There was no address to connect to (the name wasn't found)."
                    : "The connection failed (refused, or a security (TLS) error)."
                : isRedirect(http.status)
                  ? `HTTP ${http.status}: the site answers with a redirect${http.redirectHost ? ` to ${http.redirectHost}` : ""}. This check doesn't follow redirects.`
                  : `HTTP ${http.status}.`,
        cause:
          http.status === 403 || http.status === 429
            ? "The website's firewall, rate limiting or bot protection, or the reputation of your public IP. Not your router."
            : http.status !== null && http.status >= 500
              ? "The site's server reports an error: it is likely down or overloaded. Not your network."
              : http.status === 401
                ? "The site wants a login for this page. Not your network."
                : http.status !== null
                  ? "The site answered, but won't show this page to this request. Not your network."
                  : "The site is down, or something on the way drops connections to it.",
        steps:
          http.status === 403 || http.status === 429
            ? [
                "Try the site on mobile data to confirm.",
                "Wait a while and try again.",
                "Check your IP's reputation (see 6).",
              ]
            : http.status !== null
              ? ["Wait a while and try again.", "Check the site's status page or social media."]
              : controlWorks
                ? // One failing site is not the router (the article's lesson): no router steps then.
                  ["Try the site on mobile data to confirm.", DEVTOOLS_STEP]
                : ["Try the site on mobile data to confirm.", RESTART_ROUTER],
        // An answer from the site (any HTTP status) is not the router: no router page there (C19).
        fixes:
          http.status === 403 || http.status === 429
            ? ["check-ip-reputation"]
            : http.tone === "green" || http.status !== null || controlWorks
              ? []
              : ["open-router-admin"],
      },
      metadata: [
        { label: "Answer time", text: http.timeMs !== null ? `${http.timeMs} ms` : "–" },
        { label: "Address used", text: http.remoteIp ?? "–" },
        { label: "Control site", text: r.control.status ? `HTTP ${r.control.status}` : "no answer" },
      ],
    }),
    mk({
      id: "site-connections",
      title: "3. Connections to Site",
      // No address found (name unknown, offline): no connection to the site can exist, so it isn't counted.
      value: noAddress ? "–" : `${r.siteConnections} open`,
      icon: "router",
      explain: {
        what: `Open connections from this Mac to ${r.host}'s addresses. Shown for information: one site can't fill a router's connection table of thousands of entries.`,
      },
    }),
    mk({
      id: "site-total",
      title: "4. All Connections",
      value: c ? `${c.total} open` : "–",
      // Information only (C15), except when the verdict is that the connection table is full: then this
      // count is the evidence and the row says so.
      tone: !c ? "grey" : v.state === "table-full" ? "red" : undefined,
      tag: v.state === "table-full" && c ? `${c.total} open` : undefined,
      icon: "computer",
      explain: {
        what: "All open connections, and those finished but not yet cleared (closing). Both take room in the router's table.",
        why: `${c?.total} open, ${c?.halfClosed} of them closing.`,
        cause: "An app opening many connections.",
        steps: ["Quit the app with the most connections (listed in the details)."],
      },
      metadata: (c?.topApps ?? []).map((a) => ({
        label: appDisplayName(a.app),
        text: `${a.count}`,
        tone: rateAppConnections(a.count),
      })),
    }),
    mk({
      id: "site-mtu",
      title: "5. MTU",
      value: mtuValue(r.mtu),
      tone: rateMtu(r.mtu),
      icon: "path",
      explain: {
        what: 'Whether a full-size 1500-byte packet crosses the path without being split (ping with "don\'t fragment", -D on macOS).',
        rule: "Good is 1500 passing.",
        why: r.mtu?.largest ? `Only packets up to ${r.mtu.largest} bytes pass.` : "No large packet passed.",
        cause:
          r.mtu?.state === "black-hole"
            ? "A hop on the way drops full-size packets without saying so. Pages can hang half-loaded."
            : "PPPoE (DSL, fiber) or a VPN adds headers. Usually harmless; if pages hang half-loaded, it matters.",
        steps: [`Set your router's MTU to ${r.mtu?.largest ?? 1492} in its admin page.`],
        fixes: ["open-router-admin"],
      },
    }),
    mk({
      id: "site-ip",
      title: "6. Public IP",
      value: r.publicIp?.ip ?? "–",
      copyValue: r.publicIp?.ip ?? "",
      icon: "lock",
      explain: {
        what: "The address the site sees. If others misused it, sites like this one may block it: check its reputation.",
      },
      links: r.publicIp?.ip
        ? [{ title: "Check Reputation on AbuseIPDB", url: `https://www.abuseipdb.com/check/${r.publicIp.ip}` }]
        : [],
    }),
  ];
  // Native panes: the plain sentence and steps, the readings in the metadata panel.
  for (const item of items) {
    item.subtitle = item.value;
    // A problem row's tag carries the value ("Timeout", "HTTP 403"); the subtitle then stays empty, so the
    // row isn't cut off repeating it.
    if (problem(item.tone)) {
      item.tag = item.value;
      item.subtitle = undefined;
    }
    // The lead names the check without its row number ("**DNS: …**", not "**1. DNS: …**").
    item.markdown = item.markdown.replace(/^\*\*\d\. /, "**");
    // Its facts as a designed image first (no metadata table under the picture).
    const facts = factsImages(`site-${item.id}`, item.title.replace(/^\d\. /, ""), metaFacts(item.metadata), chart);
    if (facts.length) item.markdown = [...facts, item.markdown].join("\n\n");
  }

  const path = sitePath(r, v.state, items);
  // The six checks as rows: an icon tile, the check, its value, a status word over a thin bar.
  const rows: ListRowSpec[] = items.map((i) => ({
    icon: ROW_ICON[i.icon] ?? "globe",
    title: i.title.replace(/^\d\. /, ""),
    sub: i.value,
    // A check that couldn't run (offline, no answer) is "Not checked", never "OK".
    status: problem(i.tone) ? (i.tone === "red" ? "Problem" : "Check") : notChecked(i) ? "Not checked" : "OK",
    progress: notChecked(i) ? 0 : 1,
    accent: problem(i.tone),
  }));
  // Three parts, not one tall card (Raycast crops a tall image): the verdict with the path, the six checks as
  // rows, then the steps as text.
  const diagram = chart(
    "site",
    verdictCard({
      tone: v.tone,
      headline: v.headline,
      meaning: v.meaning,
      steps: [],
      path: { nodes: path.nodes, highlight: path.highlight },
    }),
  );
  // The checks wrap (never cut) and split into images of at most 400 px.
  const rowsImages = listRowsSvgs(rows, { label: `Checks for ${r.host}`, icon: "globe" }).map((svg, i) =>
    chart(i ? `site-checks-${i + 1}` : "site-checks", svg),
  );
  const verdict: Item = {
    id: "site-verdict",
    // Short row title (the diagram's callout); the full sentence heads the pane.
    title: path.highlight?.label ?? (v.tone === "green" ? "Loads from this Mac" : "Nothing local to blame"),
    value: "",
    copyValue: v.headline,
    tone: v.tone,
    icon: "verdict",
    // App names (from lsof) and the host can hold markdown characters: the alt text is escaped.
    markdown: [
      `![${mdText(`${v.headline} ${v.meaning}`)}](${diagram})`,
      ...rowsImages.map(
        (img, k) =>
          `![${mdText(k ? `More checks for ${r.host}` : `Checks: ${items.map((i) => `${i.title.replace(/^\d\. /, "")} ${i.value}`).join(", ")}`)}](${img})`,
      ),
      "**What to do**",
      v.steps
        .slice(0, 3)
        .map((s, i) => `${i + 1}. ${s}`)
        .join("\n"),
    ].join("\n\n"),
    metadata: [],
    // No router page after "not your router" (403/429), and none when the site loads.
    fixes:
      v.state === "dns-fails"
        ? r.dns.finding === "not-found"
          ? []
          : ["switch-dns-fastest", "flush-dns"]
        : v.state === "login-page"
          ? ["open-login-page"]
          : v.state === "site-refuses"
            ? ["check-ip-reputation"]
            : v.state === "site-unreachable" && r.dns.finding === "different"
              ? ["switch-dns-fastest"]
              : v.state === "offline"
                ? ["open-diagnose-connection"]
                : // An HTTP error is the site's own answer, and one failing site isn't the router.
                  v.state === "table-full" || (v.state === "site-unreachable" && !controlWorks)
                  ? ["open-router-admin"]
                  : [],
    links: [],
    aiContext: `Verdict for ${r.host}: ${v.headline}`,
  };
  return { verdict, items };
}

const notChecked = (i: Item) => i.tone === "grey" || i.value === "–" || i.value.startsWith("–");

const ROW_ICON: Record<string, NodeKind> = {
  dns: "dns",
  globe: "globe",
  router: "router",
  lock: "lock",
  computer: "mac",
  path: "path",
  wifi: "wifi",
};

/** This Mac, Router, DNS, the site: with the check that explains the problem highlighted. */
function sitePath(r: SiteReport, state: string, items: Item[]): { nodes: PathNode[]; highlight: PathHighlight | null } {
  const site = items.find((i) => i.id === "site-http");
  const tone = (id: string) => items.find((i) => i.id === id)?.tone ?? "grey";
  const c = r.connections;
  // The router isn't measured here; only a full table colors it.
  const tableTone = state === "table-full" ? "red" : "grey";
  const nodes: PathNode[] = [
    {
      kind: "mac",
      label: "This Mac",
      value: c ? `${c.total} open` : "–",
      // Connection counts are information (C15): never the accent.
      tone: tone("site-total"),
    },
    {
      kind: "router",
      label: "Router",
      // The router isn't measured here: "–", except when its table is the problem (the Mac's connection count).
      value: state === "table-full" ? "likely full" : "–",
      tone: tableTone,
    },
    {
      kind: "dns",
      label: "DNS",
      // Offline, "not found" only means nothing answered: the same words as the DNS row.
      value:
        state === "offline" && r.dns.finding === "not-found"
          ? "–"
          : r.dns.finding === "same"
            ? "same answer"
            : r.dns.finding.replace(/-/g, " "),
      tone: r.dns.tone,
    },
    {
      kind: "site",
      label: "Website",
      // The same as the Website Answer row: not checked when there was no address to connect to.
      value:
        site?.value === "–" ? "–" : r.http.status ? `HTTP ${r.http.status}` : r.http.timedOut ? "timeout" : "no answer",
      tone: site?.tone ?? r.http.tone,
    },
  ];
  let highlight: PathHighlight | null = null;
  if (state === "dns-fails")
    highlight = {
      node: 2,
      label: {
        "not-found": "Name not found",
        blocked: "Blocked by your DNS",
        "only-system-fails": "Your DNS has no answer",
        unconfirmed: "DNS unconfirmed",
        same: "DNS fails",
        cdn: "DNS fails",
        local: "Local address",
        different: "DNS answers differ",
      }[r.dns.finding],
      tone: "red",
    };
  else if (state === "site-refuses") highlight = { node: 3, label: "The website refuses you", tone: "red" };
  else if (state === "login-page") highlight = { node: 1, label: "Login page needed", tone: "red" };
  else if (state === "site-unreachable")
    highlight = {
      node: 3,
      label: r.http.status === null ? "No answer from the site" : `Site error ${r.http.status}`,
      tone: "orange",
    };
  else if (state === "offline") {
    highlight = { node: 0, label: "Nothing loads", tone: "red" };
    nodes[0] = { ...nodes[0], value: "offline", tone: "red" };
  } else if (state === "table-full") highlight = { node: 1, label: "Connection table full", tone: "red" };
  else if (state === "app-flooding")
    highlight = {
      node: 0,
      label: `${c?.topApps[0] ? appDisplayName(c.topApps[0].app) : "An app"} holds many connections`,
      tone: "blue",
    };
  else if (r.http.tone !== "green")
    highlight = {
      node: 3,
      label: r.http.status === 403 || r.http.status === 429 ? "Site refuses this network" : "No answer from the site",
      tone: r.http.tone,
    };
  else if (r.dns.tone === "orange" || r.dns.tone === "red")
    highlight = {
      node: 2,
      label: r.dns.finding === "blocked" ? "Blocked by your DNS" : "DNS answers differ",
      tone: r.dns.tone,
    };
  return { nodes, highlight };
}
