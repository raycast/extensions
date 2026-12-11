import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { links, lookupAsn } from "../api";
import { ApiSection } from "../api-section";
import { showApiError } from "../errors";
import { countryName, flag, formatCount, normalizeAsn, NOT_CHECKED } from "../format";

const SHOWN_PREFIXES = 25;

export default function AsnView({ asn, navigationTitle }: { asn: string; navigationTitle?: string }) {
  const normalized = normalizeAsn(asn);
  const { data, isLoading, error } = usePromise(lookupAsn, [normalized ?? ""], {
    execute: normalized !== null,
    onError: (e) => showApiError(e, "ASN lookup failed"),
  });

  if (normalized === null) {
    return <Detail markdown={`# Not an AS number\n\n\`${asn}\` is not an AS number. Try \`13335\` or \`AS13335\`.`} />;
  }
  if (error && !data) {
    return (
      <Detail
        markdown={`# AS${normalized}\n\n${error.message}`}
        actions={
          <ActionPanel>
            <Action.OpenInBrowser title="Open in WhatIsMyIPer" url={links.asn(normalized)} />
            <ApiSection />
          </ActionPanel>
        }
      />
    );
  }

  const v4 = data?.prefixes_v4 ?? [];
  const v6 = data?.prefixes_v6 ?? [];
  const list = (title: string, prefixes: string[], total: number | null) => {
    if (!prefixes.length) return "";
    const shown = prefixes
      .slice(0, SHOWN_PREFIXES)
      .map((p) => `- \`${p}\``)
      .join("\n");
    const more = (total ?? prefixes.length) > SHOWN_PREFIXES ? `\n\n…and more on whatismyiper.com` : "";
    return `## ${title}\n\n${shown}${more}\n\n`;
  };
  const markdown = data
    ? `# AS${data.asn} ${data.name ?? ""}\n\n${list("IPv4 Prefixes", v4, data.prefix_count_v4)}${list("IPv6 Prefixes", v6, data.prefix_count_v6)}`
    : `# AS${normalized}`;
  const country = data ? countryName(data.country_code, data.country) : null;

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={navigationTitle}
      markdown={markdown}
      metadata={
        data ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title="ASN" text={`AS${data.asn}`} />
            <Detail.Metadata.Label title="Name" text={data.name ?? NOT_CHECKED} />
            <Detail.Metadata.Label
              title="Country"
              text={country ? `${flag(data.country_code)} ${country}`.trim() : NOT_CHECKED}
            />
            {data.domain ? (
              <Detail.Metadata.Link title="Domain" text={data.domain} target={`https://${data.domain}`} />
            ) : null}
            <Detail.Metadata.Separator />
            <Detail.Metadata.Label title="IPv4 Prefixes" text={formatCount(data.prefix_count_v4) ?? NOT_CHECKED} />
            <Detail.Metadata.Label title="IPv4 Addresses" text={formatCount(data.ip_count_v4) ?? NOT_CHECKED} />
            <Detail.Metadata.Label title="IPv6 Prefixes" text={formatCount(data.prefix_count_v6) ?? NOT_CHECKED} />
            <Detail.Metadata.Separator />
            <Detail.Metadata.Label title="Data" text={(data.meta?.attribution ?? []).join(" · ") || "IPinfo Lite"} />
            <Detail.Metadata.Link title="Full Report" text="whatismyiper.com" target={links.asn(data.asn)} />
          </Detail.Metadata>
        ) : null
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.OpenInBrowser title="Open in WhatIsMyIPer" url={links.asn(normalized)} />
            <Action.CopyToClipboard title="Copy ASN" content={`AS${normalized}`} />
            {data ? (
              <Action.CopyToClipboard
                title="Copy IPv4 Prefixes"
                content={v4.join("\n")}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            ) : null}
            {data ? (
              <Action.CopyToClipboard title="Copy as JSON" icon={Icon.Code} content={JSON.stringify(data, null, 2)} />
            ) : null}
          </ActionPanel.Section>
          <ApiSection />
        </ActionPanel>
      }
    />
  );
}
