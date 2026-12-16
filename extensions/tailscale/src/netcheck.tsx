import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCliPromise } from "./hooks/useCliPromise";
import { buildDerps, getDerpMap, getNetcheck } from "./lib/tailscale";
import type { Derp } from "./lib/types";

async function loadNetcheck() {
  const [netcheck, derpMap] = await Promise.all([getNetcheck(), getDerpMap()]);
  const derps = buildDerps(netcheck, derpMap);
  return {
    netcheck,
    derps,
    preferredDERP: derps.find((derp) => derp.id === String(netcheck.PreferredDERP)),
    portMappings: (["UPnP", "PMP", "PCP"] as const).filter((mapping) => netcheck[mapping]),
  };
}

export default function Netcheck() {
  const { data, isLoading, errorView } = useCliPromise(loadNetcheck);
  const netcheck = data?.netcheck;
  const failure = errorView("Couldn’t run netcheck");
  if (failure) return <List isLoading={isLoading}>{failure}</List>;

  return (
    <List isLoading={isLoading}>
      {data && netcheck && (
        <>
          <List.Item title="UDP" subtitle={String(netcheck.UDP)} />
          <List.Item
            title="IPv4"
            subtitle={netcheck.IPv4 ? `yes, ${netcheck.GlobalV4}` : "no"}
            actions={
              netcheck.IPv4 && (
                <ActionPanel>
                  <Action.CopyToClipboard title="Copy IPv4" content={netcheck.GlobalV4} />
                  <Action.Paste title="Paste IPv4" content={netcheck.GlobalV4} />
                </ActionPanel>
              )
            }
          />
          <List.Item
            title="IPv6"
            subtitle={netcheck.IPv6 ? `yes, ${netcheck.GlobalV6}` : "no"}
            actions={
              netcheck.IPv6 && (
                <ActionPanel>
                  <Action.CopyToClipboard title="Copy IPv6" content={netcheck.GlobalV6} />
                  <Action.Paste title="Paste IPv6" content={netcheck.GlobalV6} />
                </ActionPanel>
              )
            }
          />
          <List.Item title="Mapping Varies by Destination IP" subtitle={String(netcheck.MappingVariesByDestIP)} />
          <List.Item title="Port Mapping" subtitle={data.portMappings.join(", ") || "none"} />
          <List.Item title="Nearest DERP" subtitle={data.preferredDERP?.name} />
          <List.Section title="DERP Regions">
            {data.derps.map((derp) => (
              <List.Item
                key={derp.id}
                title={derp.code}
                subtitle={`${derp.name} · ${derp.nodes?.length} node${derp.nodes?.length === 1 ? "" : "s"}`}
                accessories={[
                  ...(derp.id === data.preferredDERP?.id
                    ? [{ icon: { source: Icon.Star, tintColor: Color.Yellow } }]
                    : []),
                  { text: derp.latency ? `${derp.latency} ms` : "—" },
                ]}
                keywords={[derp.id, derp.name]}
                actions={
                  <ActionPanel>
                    <Action.Push title="Open Details" target={<DerpDetails derp={derp} />} />
                    <Action.CopyToClipboard title="Copy Name" content={derp.name} />
                    <Action.CopyToClipboard title="Copy Code" content={derp.code} />
                    {derp.latency && <Action.CopyToClipboard title="Copy Latency" content={derp.latency} />}
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        </>
      )}
    </List>
  );
}

function DerpDetails({ derp }: { derp: Derp }) {
  return (
    <List navigationTitle={`${derp.code} (${derp.name})`}>
      <List.Item title="Code" subtitle={derp.code} />
      <List.Item title="Name" subtitle={derp.name} />
      <List.Item title="ID" subtitle={derp.id} />
      <List.Section title="Latencies">
        {derp.latencies.v4 && <List.Item title="IPv4" subtitle={`${derp.latencies.v4} ms`} />}
        {derp.latencies.v6 && <List.Item title="IPv6" subtitle={`${derp.latencies.v6} ms`} />}
      </List.Section>
      <List.Section title="Servers">
        {derp.nodes?.map((node) => (
          <List.Item
            key={node.Name}
            title={node.Name}
            subtitle={node.HostName}
            keywords={[node.HostName, node.IPv4, node.IPv6].filter(Boolean)}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy Hostname" content={node.HostName} />
                {node.IPv4 && <Action.CopyToClipboard title="Copy IPv4" content={node.IPv4} />}
                {node.IPv6 && <Action.CopyToClipboard title="Copy IPv6" content={node.IPv6} />}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
