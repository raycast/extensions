import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { links, lookupWhois } from "../api";
import { ApiSection } from "../api-section";
import { showApiError } from "../errors";
import { isIpAddress, normalizeAsn } from "../format";

/** Accepts an IP or an AS number; the API takes "1.1.1.1" or "AS13335". */
function whoisQuery(input: string): string | null {
  const trimmed = input.trim();
  if (isIpAddress(trimmed)) return trimmed;
  const asn = normalizeAsn(trimmed);
  return asn ? `AS${asn}` : null;
}

export default function WhoisView({ query, navigationTitle }: { query: string; navigationTitle?: string }) {
  const normalized = whoisQuery(query);
  const { data, isLoading, error } = usePromise(lookupWhois, [normalized ?? ""], {
    execute: normalized !== null,
    onError: (e) => showApiError(e, "WHOIS lookup failed"),
  });

  if (normalized === null) {
    return (
      <Detail
        markdown={`# Not an IP address or ASN\n\nWHOIS (RDAP) works for IP addresses such as \`1.1.1.1\` and AS numbers such as \`AS13335\`.`}
      />
    );
  }

  const abuse = data?.abuse ?? [];
  const markdown = error
    ? `# ${normalized}\n\n${error.message}`
    : data
      ? `# ${data.name ?? normalized}\n\n${
          abuse.length
            ? `## Abuse Contact\n\n${abuse.map((email) => `- ${email}`).join("\n")}`
            : "The registry record lists no abuse contact."
        }`
      : `# ${normalized}`;

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={navigationTitle}
      markdown={markdown}
      metadata={
        data ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Query" text={data.query} />
            <Detail.Metadata.Label title="Name" text={data.name ?? "Not in the record"} />
            <Detail.Metadata.Label title="Registry" text={data.rir ?? "Unknown"} />
            {data.url ? <Detail.Metadata.Link title="RDAP Record" text="Open JSON" target={data.url} /> : null}
            <Detail.Metadata.Separator />
            <Detail.Metadata.Link title="Full Report" text="whatismyiper.com" target={links.whois(normalized)} />
          </Detail.Metadata>
        ) : null
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.OpenInBrowser title="Open in WhatIsMyIPer" url={links.whois(normalized)} />
            {abuse.length ? (
              <Action.CopyToClipboard title="Copy Abuse Email" icon={Icon.Envelope} content={abuse.join(", ")} />
            ) : null}
            {data?.url ? <Action.OpenInBrowser title="Open RDAP Record" url={data.url} /> : null}
          </ActionPanel.Section>
          <ApiSection />
        </ActionPanel>
      }
    />
  );
}
