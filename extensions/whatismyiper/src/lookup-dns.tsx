import { Action, ActionPanel, Icon, Keyboard, LaunchProps, List } from "@raycast/api";
import { modShift } from "./shortcuts";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { links, lookupDns } from "./api";
import { ApiSection } from "./api-section";
import { showApiError } from "./errors";
import { DNS_STATUS, formatTtl, hostFromInput, isIpAddress } from "./format";
import IpView from "./views/ip-view";

const TYPES = ["A", "AAAA", "CNAME", "MX", "TXT", "NS", "SOA", "CAA", "SRV", "PTR", "DS", "DNSKEY"];
const RESOLVERS = [
  { title: "Cloudflare", value: "cloudflare" },
  { title: "Google", value: "google" },
  { title: "Quad9", value: "quad9" },
];

export default function Command(props: LaunchProps<{ arguments: Arguments.LookupDns }>) {
  const name = hostFromInput(props.arguments.name).replace(/\.$/, "");
  const [type, setType] = useState<string>(props.arguments.type || "A");
  const [resolver, setResolver] = useState("cloudflare");
  const { data, isLoading, error } = usePromise(lookupDns, [name, type, resolver], {
    onError: (e) => showApiError(e, "DNS lookup failed"),
  });

  const status = data ? (DNS_STATUS[data.status] ?? `RCODE ${data.status}`) : null;
  const resolverTitle = RESOLVERS.find((r) => r.value === resolver)?.title ?? resolver;
  const siteActions = (
    <ActionPanel.Section>
      <Action.OpenInBrowser
        title="Open in WhatIsMyIPer"
        url={links.dns(name, type)}
        shortcut={Keyboard.Shortcut.Common.Open}
      />
      <ActionPanel.Submenu title="Resolver…" icon={Icon.Switch} shortcut={modShift("r")}>
        {RESOLVERS.map((r) => (
          <Action key={r.value} title={r.title} onAction={() => setResolver(r.value)} />
        ))}
      </ActionPanel.Submenu>
    </ActionPanel.Section>
  );

  return (
    <List
      isLoading={isLoading}
      navigationTitle={`${name} ${type}`}
      searchBarPlaceholder={`Filter ${type} records for ${name}`}
      searchBarAccessory={
        <List.Dropdown tooltip="Record Type" value={type} onChange={setType}>
          {TYPES.map((t) => (
            <List.Dropdown.Item key={t} title={t} value={t} />
          ))}
        </List.Dropdown>
      }
    >
      {error && !data ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="DNS lookup failed"
          description={error.message}
          actions={
            <ActionPanel>
              {siteActions}
              <ApiSection />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={data ? `No ${type} records` : "Looking up…"}
          description={data ? `${resolverTitle} answered ${status}${data.ad ? ", DNSSEC validated" : ""}.` : undefined}
          actions={
            <ActionPanel>
              {siteActions}
              <ApiSection />
            </ActionPanel>
          }
        />
      )}
      {data && data.answers.length ? (
        <List.Section
          title={`${data.answers.length} ${data.answers.length === 1 ? "Answer" : "Answers"}`}
          subtitle={`${resolverTitle} · ${status}${data.ad ? " · DNSSEC validated" : ""}`}
        >
          {data.answers.map((answer, index) => (
            <List.Item
              key={`${index}-${answer.data}`}
              title={answer.data}
              subtitle={answer.name !== name ? answer.name : undefined}
              accessories={[
                { tag: answer.type },
                { text: formatTtl(answer.ttl), tooltip: `TTL ${answer.ttl} seconds` },
              ]}
              actions={
                <ActionPanel>
                  <ActionPanel.Section>
                    <Action.CopyToClipboard title="Copy Value" content={answer.data} />
                    {isIpAddress(answer.data) ? (
                      <Action.Push
                        title="Look up IP Address"
                        icon={Icon.Globe}
                        target={<IpView query={answer.data} />}
                        shortcut={modShift("l")}
                      />
                    ) : null}
                    <Action.CopyToClipboard
                      title="Copy All Values"
                      content={data.answers.map((a) => a.data).join("\n")}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                  </ActionPanel.Section>
                  {siteActions}
                  <ApiSection />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : null}
    </List>
  );
}
