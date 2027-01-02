import { Action, ActionPanel, Icon, List, Keyboard } from "@raycast/api";
import { useTool } from "./api";
import { ErrorActions, errorTitle } from "./error-actions";
import { short, usd } from "./format";
import { TokenDetail } from "./token-detail";

interface Match {
  token: string | null;
  tokenAddress: string | null;
  chain: string | null;
  distinctTraders: number;
  firstEntryAt: string;
  lastEntryAt: string;
  traders: Array<{ handle: string | null; userId: string | null; usdValue: number | null; at: string }>;
}

interface Entries {
  windowMinutes?: number;
  coveredFrom?: string | null;
  coveredTo?: string;
  alertsScanned?: number;
  matches?: Match[];
}

function time(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function detailMarkdown(m: Match): string {
  return [
    `## ${m.token ?? short(m.tokenAddress)}`,
    `${m.distinctTraders} tracked traders bought between ${time(m.firstEntryAt)} and ${time(m.lastEntryAt)}.`,
    "",
    "| Trader | Position | Time |",
    "| --- | ---: | --- |",
    ...m.traders.map((t) => `| ${t.handle ? `@${t.handle}` : short(t.userId)} | ${usd(t.usdValue)} | ${time(t.at)} |`),
    "",
    "_Position is the trader's current position value, not the buy size._",
  ].join("\n");
}

export default function Command() {
  const { data, isLoading, error, revalidate } = useTool<Entries>("stalkchain_fomo_multi_trader_entries", {
    windowMinutes: 60,
    minTraders: 2,
  });
  const matches = data?.data?.matches ?? [];

  return (
    <List isLoading={isLoading} isShowingDetail={matches.length > 0} searchBarPlaceholder="Filter tokens">
      {error && !matches.length ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={errorTitle(error, "Could not load entries")}
          description={error.message}
          actions={<ErrorActions error={error} onRetry={revalidate} />}
        />
      ) : (
        <List.EmptyView
          icon={Icon.Binoculars}
          title="No shared entries in the last hour"
          description="No token was bought by two or more tracked traders in the last 60 minutes."
        />
      )}
      {matches.map((m) => (
        <List.Item
          key={`${m.chain}:${m.tokenAddress ?? m.token}`}
          icon={Icon.Coins}
          title={m.token ?? short(m.tokenAddress)}
          keywords={[m.chain ?? "", m.tokenAddress ?? "", ...m.traders.map((t) => t.handle ?? "")]}
          accessories={[{ tag: m.chain ?? "unknown" }, { text: `${m.distinctTraders}`, icon: Icon.TwoPeople }]}
          detail={<List.Item.Detail markdown={detailMarkdown(m)} />}
          actions={
            <ActionPanel>
              {m.chain === "solana" && m.tokenAddress && (
                <Action.Push
                  title="Check Token"
                  icon={Icon.Shield}
                  target={<TokenDetail mint={m.tokenAddress} nested />}
                />
              )}
              {m.tokenAddress && <Action.CopyToClipboard title="Copy Token Address" content={m.tokenAddress} />}
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
