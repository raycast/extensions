import { execFile } from "node:child_process";
import { Resolver } from "node:dns/promises";
import { connect } from "node:tls";
import { getDomain } from "tldts";
import { head } from "./public-http";

export type Level = "ok" | "warn" | "error" | "info";
export type Row = { label: string; value: string; level: Level; note?: string };
export type Mode = "public" | "authoritative";
export type RecordType = "A" | "AAAA" | "CNAME" | "MX" | "NS" | "TXT";

const row = (label: string, value: string, level: Level = "info", note?: string): Row => ({
  label,
  value,
  level,
  note,
});

/** Accepts a domain, URL or email address and returns the ASCII host name, or undefined. */
export function parseHost(input: string): string | undefined {
  let text = input.trim();
  if (!text || /\s/.test(text)) return;
  if (!text.includes("://")) text = "http://" + text.slice(text.lastIndexOf("@") + 1);
  try {
    const host = new URL(text).hostname.replace(/\.$/, "");
    const label = "(?!-)[a-z0-9_-]{1,63}(?<!-)";
    return new RegExp(`^(${label}\\.)+(?!\\d+$)${label}$`).test(host) ? host : undefined;
  } catch {
    return;
  }
}

function resolver(servers: string[]) {
  const r = new Resolver({ timeout: 2500, tries: 2 });
  r.setServers(servers);
  return r;
}

const PUBLIC = ["1.1.1.1", "1.0.0.1"];
const pub = resolver(PUBLIC);

/** "No such record" is an answer (empty list). Timeouts and server failures are errors. */
async function ask(r: Resolver, name: string, type: RecordType): Promise<string[]> {
  try {
    if (type === "MX") {
      const mx = await r.resolveMx(name);
      return mx.sort((a, b) => a.priority - b.priority).map((m) => `${m.priority} ${m.exchange || "."}`);
    }
    if (type === "TXT") return (await r.resolveTxt(name)).map((parts) => parts.join(""));
    const values =
      type === "A"
        ? await r.resolve4(name)
        : type === "AAAA"
          ? await r.resolve6(name)
          : type === "NS"
            ? await r.resolveNs(name)
            : await r.resolveCname(name);
    return values.sort();
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOTFOUND" || code === "ENODATA") return [];
    throw new Error(`${type} ${name}: ${code}`);
  }
}

/** The closest parent (or the name itself) that has NS records. */
export async function findZone(name: string): Promise<{ zone: string; ns: string[] } | undefined> {
  const labels = name.split(".");
  for (let i = 0; i < labels.length - 1; i++) {
    const zone = labels.slice(i).join(".");
    const ns = await ask(pub, zone, "NS");
    if (ns.length) return { zone, ns };
  }
}

const addressesOf = async (names: string[]) =>
  (await Promise.all(names.slice(0, 3).map((name) => ask(pub, name, "A")))).flat();

/** The NS records the parent zone hands out right now. Resolver caches can lag behind a nameserver change. */
async function queryDelegation(zone: string): Promise<string[]> {
  const labels = zone.split(".");
  for (let i = 1; i < labels.length; i++) {
    const parents = await ask(pub, labels.slice(i).join("."), "NS");
    if (!parents.length) continue;
    // Ask one parent server after the other, so a single timeout does not decide the result.
    for (const name of parents) {
      const [server] = await ask(pub, name, "A");
      if (!server) continue;
      // Node cannot read referrals, so this needs dig.
      const args = [`@${server}`, zone, "NS", "+norecurse", "+noall", "+answer", "+authority", "+time=2", "+tries=1"];
      const { out } = await run("/usr/bin/dig", args, 5000);
      const found = out.split("\n").flatMap((line) => {
        const [owner, , , type, target] = line.split(/\s+/);
        return type === "NS" && owner.toLowerCase() === `${zone}.` ? [target.replace(/\.$/, "").toLowerCase()] : [];
      });
      if (found.length) return found;
    }
    break;
  }
  // Falling back to cached nameservers could pass old answers off as current ones.
  throw new Error(`Could not get the delegation of ${zone} from its parent zone`);
}

// One check asks for the same zone dozens of times, so remember the answer for a few seconds.
const delegations = new Map<string, { at: number; ns: Promise<string[]> }>();
function delegation(zone: string): Promise<string[]> {
  const cached = delegations.get(zone);
  if (cached && Date.now() - cached.at < 5000) return cached.ns;
  const ns = queryDelegation(zone);
  delegations.set(zone, { at: Date.now(), ns });
  return ns;
}

async function serversFor(name: string, mode: Mode): Promise<Resolver> {
  if (mode === "public") return pub;
  const found = await findZone(name);
  const ips = found ? await addressesOf(await delegation(found.zone)) : [];
  if (!ips.length) throw new Error(`No authoritative nameserver found for ${name}`);
  return resolver(ips);
}

/** Looks up a record and follows CNAMEs, which authoritative servers do not do across zones. */
export async function lookup(name: string, type: RecordType, mode: Mode): Promise<string[]> {
  // A recursive resolver follows CNAMEs itself.
  if (mode === "public") return ask(pub, name, type);
  let current = name;
  for (let depth = 0; depth < 6; depth++) {
    const r = await serversFor(current, mode);
    if (type === "CNAME") return ask(r, current, type);
    // Some servers reject CNAME queries, so a failure here must not hide the record itself.
    const [target] = await ask(r, current, "CNAME").catch(() => []);
    if (!target) return ask(r, current, type);
    current = target;
  }
  throw new Error(`CNAME chain too long at ${name}`);
}

async function guard(label: string, work: () => Promise<Row[]>): Promise<Row[]> {
  try {
    return await work();
  } catch (error) {
    return [row(label, "Lookup failed", "error", (error as Error).message)];
  }
}

const reverse = async (ip: string) => (await pub.reverse(ip).catch(() => [] as string[])).join(", ");

export async function checkDns(host: string, mode: Mode): Promise<Row[]> {
  const addresses = (type: "A" | "AAAA") =>
    guard(type, async () => {
      const ips = await lookup(host, type, mode);
      if (!ips.length) return [row(type, "none", type === "A" ? "warn" : "info")];
      return Promise.all(ips.map(async (ip) => row(type, ip, "ok", (await reverse(ip)) || "no reverse DNS")));
    });
  const simple = (type: "CNAME" | "NS", name: string) =>
    guard(type, async () => {
      const values = await lookup(name, type, mode);
      return values.map((v) => row(type, v));
    });
  const ns = guard("NS", async () => {
    const found = await findZone(host);
    if (!found) return [row("NS", "none", "error", "No zone found. Is the domain registered and delegated?")];
    const names = mode === "public" ? found.ns : await ask(await serversFor(found.zone, mode), found.zone, "NS");
    return names.sort().map((v) => row("NS", v, "info", `zone ${found.zone}`));
  });
  return (await Promise.all([addresses("A"), addresses("AAAA"), simple("CNAME", host), ns])).flat();
}

export function judgeSpf(records: string[]): Row {
  const spf = records.filter((t) => /^v=spf1(\s|$)/i.test(t));
  if (!spf.length) return row("SPF", "missing", "error");
  if (spf.length > 1) return row("SPF", spf.join(" | "), "error", "Multiple SPF records are invalid");
  const record = spf[0];
  const all = /(?:^|\s)([+?~-]?)all(?:\s|$)/i.exec(record);
  if (!all) {
    return /\sredirect=/i.test(record)
      ? row("SPF", record, "ok", "Policy comes from redirect")
      : row("SPF", record, "warn", "No 'all' mechanism");
  }
  if (all[1] === "" || all[1] === "+") return row("SPF", record, "error", "+all allows every sender");
  if (all[1] === "?") return row("SPF", record, "warn", "?all is neutral and protects nothing");
  return row("SPF", record, "ok");
}

const isDmarc = (record: string) => /^v=DMARC1\s*(;|$)/i.test(record);

export function judgeDmarc(records: string[], name: string, inherited: boolean): Row {
  const dmarc = records.filter(isDmarc);
  if (!dmarc.length) return row("DMARC", "missing", "error");
  if (dmarc.length > 1) return row("DMARC", dmarc.join(" | "), "error", "Multiple DMARC records are ignored");
  const tag = (key: string) => new RegExp(`(?:^|;)\\s*${key}\\s*=([^;]*)`, "i").exec(dmarc[0])?.[1].trim();
  const policy = ((inherited && tag("sp")) || tag("p"))?.toLowerCase();
  const source = inherited ? `Inherited from ${name}. ` : "";
  if (policy === "reject" || policy === "quarantine") return row("DMARC", dmarc[0], "ok", source || undefined);
  return row("DMARC", dmarc[0], "warn", source + (policy === "none" ? "Policy none only monitors" : "No valid policy"));
}

const SELECTORS = [
  ...["default", "dkim", "mail", "smtp", "google", "selector1", "selector2", "s1", "s2", "k1", "k2", "k3"],
  ...["key1", "key2", "sig1", "fm1", "fm2", "fm3", "protonmail", "protonmail2", "protonmail3", "mxvault", "zoho"],
];

export async function checkMail(host: string, mode: Mode, extraSelectors: string[] = []): Promise<Row[]> {
  const mx = guard("MX", async () => {
    const records = await lookup(host, "MX", mode);
    if (!records.length) return [row("MX", "none", "warn", "Mail would go to the A/AAAA record")];
    if (records.length === 1 && records[0].endsWith(" .")) return [row("MX", "null MX", "info", "Accepts no mail")];
    return Promise.all(
      records.map(async (record) => {
        const target = record.split(" ")[1];
        const ips = [...(await lookup(target, "A", mode)), ...(await lookup(target, "AAAA", mode))];
        if (!ips.length) return row("MX", record, "error", "Target has no address");
        const names = await Promise.all(ips.map(async (ip) => `${ip} (${(await reverse(ip)) || "no PTR"})`));
        return row("MX", record, "ok", names.join(", "));
      }),
    );
  });
  const spf = guard("SPF", async () => [judgeSpf(await lookup(host, "TXT", mode))]);
  const dmarc = guard("DMARC", async () => {
    let name = host;
    let records = await lookup(`_dmarc.${name}`, "TXT", mode);
    // The organizational domain, not the DNS zone: a delegated subdomain still inherits from it.
    const organization = getDomain(host, { allowPrivateDomains: true });
    if (!records.some(isDmarc) && organization && organization !== host) {
      name = organization;
      records = await lookup(`_dmarc.${name}`, "TXT", mode);
    }
    return [judgeDmarc(records, name, name !== host)];
  });
  const dkim = guard("DKIM", async () => {
    const selectors = [...new Set([...extraSelectors, ...SELECTORS])];
    let failed = 0;
    const found = await Promise.all(
      selectors.map(async (selector) => {
        try {
          const records = await lookup(`${selector}._domainkey.${host}`, "TXT", mode);
          const key = records.find((t) => /(^|;)\s*p=/.test(t));
          if (key === undefined) return;
          const revoked = /(^|;)\s*p=\s*(;|$)/.test(key);
          return row(`DKIM ${selector}`, key, revoked ? "warn" : "ok", revoked ? "Key is revoked" : undefined);
        } catch {
          failed++;
        }
      }),
    );
    const rows = found.filter((r): r is Row => !!r);
    const unanswered = failed ? `, ${failed} lookups failed` : "";
    if (rows.length) return rows;
    return [row("DKIM", "no key found", "info", `Tried ${selectors.length} selectors${unanswered}`)];
  });
  return (await Promise.all([mx, spf, dmarc, dkim])).flat();
}

async function redirectChain(start: string): Promise<Row[]> {
  const label = start.startsWith("https") ? "HTTPS" : "HTTP";
  const steps: string[] = [];
  let url = start;
  try {
    for (let hop = 0; hop < 8; hop++) {
      const response = await head(new URL(url), 8000);
      steps.push(`${response.status} ${url}`);
      const { location } = response;
      if (response.status < 300 || response.status >= 400 || !location) {
        const insecure = url.startsWith("http:");
        const level = response.status >= 400 ? "error" : insecure ? "warn" : "ok";
        const note = insecure && response.status < 400 ? "Ends without HTTPS" : undefined;
        return [row(label, steps.join(" → "), level, note)];
      }
      url = new URL(location, url).href;
    }
    return [row(label, steps.join(" → "), "error", "Too many redirects")];
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException;
    const path = [...steps, url].join(" → ");
    if (code === "PRIVATE_ADDRESS") return [row(label, path, "warn", message)];
    return [row(label, path, "error", code === "ABORT_ERR" ? "Timeout" : (code ?? message))];
  }
}

function certificate(host: string): Promise<Row[]> {
  return new Promise((done) => {
    const fail = (message: string) => done([row("Certificate", "not available", "error", message)]);
    // Invalid certificates are accepted on purpose so they can be inspected. No data is sent.
    const socket = connect({ host, port: 443, servername: host, rejectUnauthorized: false }, () => {
      const cert = socket.getPeerCertificate();
      const problem = socket.authorizationError;
      socket.destroy();
      if (!cert.valid_to) return fail("Server sent no certificate");
      const until = new Date(cert.valid_to);
      const days = Math.floor((until.getTime() - Date.now()) / 86_400_000);
      const level = problem || days < 0 ? "error" : days < 14 ? "warn" : "ok";
      const issuer = [cert.issuer.O, cert.issuer.CN].flat().filter(Boolean).join(" ");
      done([
        row(
          "Certificate",
          `valid until ${until.toISOString().slice(0, 10)} (${days} days)`,
          level,
          String(problem || ""),
        ),
        row("Issuer", issuer),
        row("Names", (cert.subjectaltname ?? "").replaceAll("DNS:", "")),
      ]);
    });
    socket.setTimeout(8000, () => {
      socket.destroy();
      fail("Timeout");
    });
    socket.on("error", (error) => fail(error.message));
  });
}

function run(file: string, args: string[], timeout: number): Promise<{ out: string; failed: boolean }> {
  return new Promise((done) =>
    execFile(file, args, { timeout, maxBuffer: 2_000_000 }, (error, stdout, stderr) =>
      done({ out: stdout || stderr, failed: !!error }),
    ),
  );
}

async function ping(host: string): Promise<Row[]> {
  const { out } = await run("/sbin/ping", ["-c", "3", "-t", "5", host], 8000);
  const times = /= [\d.]+\/([\d.]+)\//.exec(out);
  const loss = /([\d.]+)% packet loss/.exec(out);
  if (!times) return [row("Ping", "no reply", "warn", "ICMP may be filtered")];
  const lost = Number(loss?.[1] ?? 0);
  return [row("Ping", `${times[1]} ms average`, lost ? "warn" : "ok", lost ? `${lost}% packet loss` : undefined)];
}

export async function checkWeb(host: string): Promise<Row[]> {
  const parts = await Promise.all([
    redirectChain(`https://${host}/`),
    redirectChain(`http://${host}/`),
    certificate(host),
    ping(host),
  ]);
  return parts.flat();
}

const WHOIS_FIELDS: [string, RegExp][] = [
  ["Registrar", /^\s*(?:registrar|Registrar Name)\s*:\s*(.+)$/gim],
  ["Created", /^\s*(?:Creation Date|created|Registered on)\s*:\s*(.+)$/gim],
  ["Updated", /^\s*(?:Updated Date|Changed|last-update|Last updated)\s*:\s*(.+)$/gim],
  [
    "Expires",
    /^\s*(?:Registry Expiry Date|Registrar Registration Expiration Date|Expiry date|paid-till)\s*:\s*(.+)$/gim,
  ],
  ["Status", /^\s*(?:Domain Status|Status)\s*:\s*(\S+)/gim],
];

export async function checkWhois(host: string): Promise<{ rows: Row[]; raw: string; domain: string }> {
  const domain = (await findZone(host).catch(() => undefined))?.zone ?? host.split(".").slice(-2).join(".");
  const record = new RegExp(`^\\s*Domain(?: Name)?:\\s*${domain.replaceAll(".", "\\.")}\\s*$`, "im");
  let { out, failed } = await run("/usr/bin/whois", [domain], 15000);
  // macOS whois does not follow every referral (e.g. .uk), so ask the registry directly.
  if (!record.test(out)) {
    const referral = /^whois:[ \t]*(\S+)/m.exec(out)?.[1] ?? "";
    // The referral is remote input: only accept something that is a host name.
    const server = parseHost(referral) ?? `whois.nic.${domain.split(".").pop()}`;
    const direct = await run("/usr/bin/whois", ["-h", server, domain], 15000);
    if (record.test(direct.out)) ({ out, failed } = direct);
  }
  const start = out.search(record);
  const answer = start < 0 ? "" : out.slice(start);
  const rows = WHOIS_FIELDS.flatMap(([label, pattern]) => {
    const values = [...new Set([...answer.matchAll(pattern)].map((m) => m[1].trim()))];
    if (!values.length) return [];
    let level: Level = "info";
    if (label === "Status" && values.includes("free")) level = "warn";
    if (label === "Expires") {
      const days = (new Date(values[0]).getTime() - Date.now()) / 86_400_000;
      if (days < 30) level = days < 0 ? "error" : "warn";
    }
    return [row(label, label === "Status" ? values.join(", ") : values[0], level)];
  });
  if (!rows.length) {
    rows.push(row("Whois", failed ? "lookup failed" : "see full record", failed ? "error" : "info"));
  }
  return { rows, raw: out, domain };
}

export const RESOLVERS: [string, string, string][] = [
  ["Cloudflare", "Global", "1.1.1.1"],
  ["Google", "Global", "8.8.8.8"],
  ["Quad9", "Global", "9.9.9.9"],
  ["OpenDNS", "US", "208.67.222.222"],
  ["UltraDNS", "US", "64.6.64.6"],
  ["Level3", "US", "4.2.2.1"],
  ["Control D", "Canada", "76.76.2.0"],
  ["DNS.WATCH", "Germany", "84.200.69.80"],
  ["AdGuard", "Cyprus", "94.140.14.140"],
  ["Yandex", "Russia", "77.88.8.8"],
  ["AliDNS", "China", "223.5.5.5"],
  ["DNSPod", "China", "119.29.29.29"],
  ["HiNet", "Taiwan", "168.95.1.1"],
  ["LG U+", "South Korea", "164.124.101.2"],
  ["UOL", "Brazil", "200.221.11.100"],
];

export type Answer = { name: string; region: string; ip: string; values?: string[]; error?: string };

export async function propagation(host: string, type: RecordType) {
  // The resolvers are still worth showing when the authoritative servers cannot be reached.
  const reference = lookup(host, type, "authoritative").then(
    (expected) => ({ expected, expectedError: undefined }),
    (error: Error) => ({ expected: undefined, expectedError: error.message }),
  );
  const answers: Answer[] = await Promise.all(
    RESOLVERS.map(async ([name, region, ip]) => {
      try {
        return { name, region, ip, values: await ask(resolver([ip]), host, type) };
      } catch (error) {
        return { name, region, ip, error: (error as Error).message };
      }
    }),
  );
  return { ...(await reference), answers };
}

// Known services, matched against MX targets and reverse DNS names.
const PROVIDERS: [RegExp, string][] = [
  [/\.mail\.protection\.outlook\.com$|\.mx\.microsoft$/, "Microsoft 365"],
  [/(^|\.)(aspmx\.l\.google|googlemail|smtp\.google|psmtp)\.com$/, "Google Workspace / Gmail"],
  [/\.(kundenserver\.de|1and1\.com)$|(^|\.)(ionos\.[a-z]+|kundenserver\.de)$/, "IONOS"],
  [/\.(rzone\.de|strato\.de)$/, "Strato"],
  [/\.(kasserver\.com|all-inkl\.com)$/, "All-Inkl"],
  [/\.(your-server\.de|hetzner\.(com|de))$/, "Hetzner"],
  [/\.mailbox\.org$/, "mailbox.org"],
  [/\.(protonmail\.ch|proton\.me)$/, "Proton Mail"],
  [/\.(messagingengine\.com)$/, "Fastmail"],
  [/\.(icloud\.com|mail\.me\.com)$/, "iCloud Mail"],
  [/\.zoho\.(com|eu)$/, "Zoho Mail"],
  [/\.mx\.cloudflare\.net$/, "Cloudflare Email Routing (forwarding)"],
  [/\.pphosted\.com$|\.ppe-hosted\.com$/, "Proofpoint (mail filter)"],
  [/\.mimecast\.com$/, "Mimecast (mail filter)"],
  [/\.(hornetsecurity|antispameurope)\.com$/, "Hornetsecurity (mail filter)"],
];

export const knownProvider = (name: string) => PROVIDERS.find(([pattern]) => pattern.test(name.toLowerCase()))?.[1];

/** Reverse-lookup label used by Team Cymru's IP-to-ASN DNS service. */
export function originName(ip: string): string {
  if (!ip.includes(":")) return `${ip.split(".").reverse().join(".")}.origin.asn.cymru.com`;
  const [head, tail] = ip.split("::").map((part) => (part ? part.split(":") : []));
  const groups = tail ? [...head, ...Array(8 - head.length - tail.length).fill("0"), ...tail] : head;
  const nibbles = groups.map((group) => group.padStart(4, "0")).join("");
  return `${[...nibbles].reverse().join(".")}.origin6.asn.cymru.com`;
}

/** The network that announces an address, e.g. "Hetzner Online GmbH (AS24940)". */
async function network(ip: string): Promise<string | undefined> {
  const asn = (await ask(pub, originName(ip), "TXT"))[0]?.split(/[ |]+/)[0];
  if (!asn) return;
  const name = (await ask(pub, `AS${asn}.asn.cymru.com`, "TXT"))[0]?.split("|").pop()?.trim();
  if (!name) return `AS${asn}`;
  const short = name.replace(/,\s*[A-Z]{2}$/, "");
  return `${short.split(" - ").pop()} (AS${asn})`;
}

async function hostOf(label: string, name: string, mode: Mode, via?: string): Promise<Row[]> {
  let ips = await lookup(name, "A", mode);
  if (!ips.length) ips = await lookup(name, "AAAA", mode);
  if (!ips.length) return [row(label, via ? (knownProvider(via) ?? "unknown") : "no address", "warn", via)];
  const ptr = await reverse(ips[0]);
  const net = await network(ips[0]).catch(() => undefined);
  const provider = knownProvider(via ?? "") ?? knownProvider(ptr);
  const value = provider ?? net ?? "unknown";
  const note = [provider && net, via, ips[0], ptr].filter(Boolean).join(" · ");
  const proxy = /cloudflare|akamai|fastly|cloudfront/i.test(`${net} ${ptr}`) && label === "Web Host";
  return [
    row(label, proxy ? `${value}, CDN/proxy` : value, "info", proxy ? `Origin server is hidden · ${note}` : note),
  ];
}

export async function checkHosting(host: string, mode: Mode): Promise<Row[]> {
  const web = guard("Web Host", () => hostOf("Web Host", host, mode));
  const mail = guard("Mail Host", async () => {
    // For www.example.com the mail setup usually lives on the zone itself.
    let domain = host;
    let records = await lookup(domain, "MX", mode);
    const zone = (await findZone(host))?.zone;
    if (!records.length && zone && zone !== host) {
      domain = zone;
      records = await lookup(domain, "MX", mode);
    }
    if (!records.length) return [row("Mail Host", "no MX record", "warn")];
    const targets = records.map((record) => record.split(" ")[1]).filter((target) => target !== ".");
    if (!targets.length) return [row("Mail Host", "accepts no mail", "info", "null MX")];
    const rows = (await Promise.all(targets.map((target) => hostOf("Mail Host", target, mode, target)))).flat();
    // Several MX targets usually belong to the same provider: one row each.
    return rows.filter((r, index) => rows.findIndex((other) => other.value === r.value) === index);
  });
  return (await Promise.all([web, mail])).flat();
}
