import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { myIp } from "./api";
import { ApiSection } from "./api-section";
import { IpActions, IpMetadata } from "./components";
import { errorText, showApiError } from "./errors";
import { flag, place } from "./format";
import { Family, IpRecord } from "./types";

interface Side {
  record: IpRecord | null;
  error: string | null;
}

// Network errors that mean "this Mac has no route for that family", not "the site is down".
const NO_ROUTE = new Set(["ENETUNREACH", "EHOSTUNREACH", "EADDRNOTAVAIL", "ENOTFOUND", "EAI_AGAIN", "EAFNOSUPPORT"]);

async function side(family: Family): Promise<Side> {
  try {
    const record = await myIp(family);
    // Without real IPv6 a pinned request can still arrive over IPv4 (an IPv4-mapped
    // address, NAT64 or a proxy). Then the server sees the IPv4 address: don't show it twice.
    if (record.version !== family) return { record: null, error: `No IPv${family} connection on this network.` };
    return { record, error: null };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code && NO_ROUTE.has(code)) return { record: null, error: `No IPv${family} connection on this network.` };
    return { record: null, error: errorText(error) };
  }
}

async function both(): Promise<{ v4: Side; v6: Side }> {
  const [v4, v6] = await Promise.all([side(4), side(6)]);
  if (!v4.record && !v6.record) throw new Error(v4.error ?? v6.error ?? "whatismyiper.com could not be reached.");
  return { v4, v6 };
}

function Row({ family, side, onRefresh }: { family: Family; side: Side | undefined; onRefresh: () => void }) {
  const record = side?.record;
  if (!record) {
    return (
      <List.Item
        title={`IPv${family}`}
        subtitle={side ? "Not available" : "Checking…"}
        icon={Icon.Globe}
        detail={<List.Item.Detail markdown={side?.error ? `# IPv${family}\n\n${side.error}` : ""} />}
        actions={
          <ActionPanel>
            <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={onRefresh} />
            <ApiSection />
          </ActionPanel>
        }
      />
    );
  }
  const where = place(record.location);
  return (
    <List.Item
      title={record.ip}
      subtitle={`IPv${family}`}
      icon={Icon.Globe}
      keywords={[`ipv${family}`]}
      accessories={where ? [{ text: `${flag(record.location?.country_code)} ${where}`.trim() }] : []}
      detail={<List.Item.Detail metadata={<IpMetadata record={record} Metadata={List.Item.Detail.Metadata} />} />}
      actions={<IpActions record={record} onRefresh={onRefresh} />}
    />
  );
}

export default function Command() {
  const { data, isLoading, error, revalidate } = useCachedPromise(both, [], {
    onError: (e) => showApiError(e, "Could not get your IP address"),
  });

  if (error && !data) {
    return (
      <List isLoading={isLoading}>
        <List.EmptyView
          icon={Icon.WifiDisabled}
          title="Could not get your IP address"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <ApiSection />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List isLoading={isLoading} isShowingDetail searchBarPlaceholder="Filter IPv4 or IPv6">
      <List.Section title="Your Public IP Address">
        <Row family={4} side={data?.v4} onRefresh={revalidate} />
        <Row family={6} side={data?.v6} onRefresh={revalidate} />
      </List.Section>
    </List>
  );
}
