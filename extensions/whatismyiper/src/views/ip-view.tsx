import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { links, lookupDns, lookupIp, myIp, reverseDns } from "../api";
import { ApiSection } from "../api-section";
import { IpActions, IpMetadata } from "../components";
import { showApiError } from "../errors";
import { hostFromInput, isHostName, isIpAddress, place } from "../format";
import { IpRecord } from "../types";

interface Looked {
  record: IpRecord;
  host: string | null;
  rdns: string | null | undefined;
}

async function resolveHost(host: string): Promise<string> {
  for (const type of ["A", "AAAA"]) {
    const result = await lookupDns(host, type);
    const answer = result.answers.find((a) => a.type === type && isIpAddress(a.data));
    if (answer) return answer.data;
  }
  throw new Error(`${host} has no A or AAAA record.`);
}

async function ptr(ip: string): Promise<string | null | undefined> {
  try {
    const result = await reverseDns(ip);
    // Only NOERROR (0) and NXDOMAIN (3) are real answers; SERVFAIL and the rest mean not checked.
    if (result.status !== 0 && result.status !== 3) return undefined;
    const answer = result.answers.find((a) => a.type === "PTR");
    return answer ? answer.data.replace(/\.$/, "") : null;
  } catch {
    return undefined; // Not checked: leave the row out rather than say "none".
  }
}

async function look(input: string): Promise<Looked> {
  const query = hostFromInput(input);
  if (!query) {
    const record = await myIp();
    return { record, host: null, rdns: await ptr(record.ip) };
  }
  if (isIpAddress(query)) {
    const [record, rdns] = await Promise.all([lookupIp(query), ptr(query)]);
    return { record, host: null, rdns };
  }
  if (isHostName(query)) {
    const ip = await resolveHost(query);
    const [record, rdns] = await Promise.all([lookupIp(ip), ptr(ip)]);
    return { record, host: query, rdns };
  }
  throw new Error(`"${input.trim()}" is not an IP address or host name.`);
}

function summary({ record, host }: Looked): string {
  const lines = [`# ${record.ip}`];
  if (host) lines.push(`Resolved from **${host}**.`);
  const where = place(record.location);
  const network = record.network?.as_name;
  if (where || network) lines.push([where, network].filter(Boolean).join(" · "));
  const privacy = record.privacy;
  const listed = [
    privacy?.tor === true ? "a **Tor exit** list" : null,
    privacy?.icloud_private_relay === true ? "the **iCloud Private Relay** egress list" : null,
    privacy?.vpn_or_datacenter === true ? "a **VPN or datacenter** list" : null,
  ].filter(Boolean);
  if (listed.length) {
    lines.push(`This address is on ${listed.join(", ")}.`);
    if (privacy?.vpn_or_datacenter === true && privacy.tor !== true && privacy.icloud_private_relay !== true) {
      lines.push("_A VPN or datacenter list match can also be an ordinary hosting range. It does not prove a VPN._");
    }
  }
  lines.push(
    "_City-level location from free databases is approximate. “Not checked” means the source was missing or out of date, not “no”._",
  );
  return lines.join("\n\n");
}

export default function IpView({ query }: { query: string }) {
  const { data, isLoading, error, revalidate } = usePromise(look, [query], {
    onError: (e) => showApiError(e),
  });

  if (error && !data) {
    return (
      <Detail
        markdown={`# Lookup failed\n\n${error.message}`}
        actions={
          <ActionPanel>
            <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            {isIpAddress(query) ? (
              <Action.OpenInBrowser title="Open in WhatIsMyIPer" url={links.ip(query.trim())} />
            ) : null}
            <ApiSection />
          </ActionPanel>
        }
      />
    );
  }

  return (
    <Detail
      isLoading={isLoading}
      markdown={data ? summary(data) : ""}
      metadata={data ? <IpMetadata record={data.record} rdns={data.rdns} Metadata={Detail.Metadata} /> : null}
      actions={data ? <IpActions record={data.record} onRefresh={revalidate} /> : null}
    />
  );
}
