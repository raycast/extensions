import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { useTool } from "./api";
import { ErrorActions, errorTitle } from "./error-actions";
import { num, pct, short, usd } from "./format";

interface ClosedTrade {
  token?: string;
  address?: string;
  chain?: string;
  realizedPnlUsd?: number;
  closedAt?: string;
}

interface TraderReport {
  identity: {
    handle?: string;
    userId?: string;
    displayName?: string;
    verified?: boolean;
    wallets?: { solana?: string | string[] | null; evm?: string | string[] | null } | null;
    pnl?: Record<string, number | null> | null;
    pnlUsd?: number | null;
    volumeUsd?: number | null;
    trades?: number | null;
    followers?: number | null;
    accountAgeDays?: number | null;
    twitter?: string | null;
  } | null;
  portfolio: {
    totalValueUsd?: number;
    positions?: number;
    top5ConcentrationPct?: number | null;
    topHoldings?: Array<{ symbol?: string; chain?: string; valueUsd?: number; portfolioPct?: number | null }>;
  } | null;
  closedPositions: {
    closedSampled?: number;
    wins?: number;
    losses?: number;
    winRatePct?: number | null;
    realizedPnlUsdSampled?: number | null;
    best?: ClosedTrade | null;
    worst?: ClosedTrade | null;
  } | null;
}

function walletList(value: string | string[] | null | undefined): string[] {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function trade(t: ClosedTrade | null | undefined): string {
  if (!t) return "–";
  return `${t.token ?? short(t.address)}${t.chain ? ` on ${t.chain}` : ""}: ${usd(t.realizedPnlUsd, { sign: true })}`;
}

function buildMarkdown(handle: string, r: TraderReport, notes: string[]): string {
  const id = r.identity;
  const lines = [`# @${id?.handle ?? handle}${id?.verified ? " ✓" : ""}`];
  if (id?.displayName) lines.push(id.displayName);
  const pnl = Object.entries(id?.pnl ?? {}).filter(([, v]) => v !== null && v !== undefined);
  if (pnl.length) {
    lines.push(
      "## PnL",
      "| Window | PnL |",
      "| --- | ---: |",
      ...pnl.map(([w, v]) => `| ${w} | ${usd(v, { sign: true })} |`),
    );
  }
  const c = r.closedPositions;
  if (c) {
    lines.push(
      "## Closed Positions",
      `- Sampled: ${num(c.closedSampled)} (${num(c.wins)} wins, ${num(c.losses)} losses)`,
      `- Win rate: ${pct(c.winRatePct)}`,
      `- Realized PnL in sample: ${usd(c.realizedPnlUsdSampled, { sign: true })}`,
      `- Best: ${trade(c.best)}`,
      `- Worst: ${trade(c.worst)}`,
    );
  }
  const holdings = r.portfolio?.topHoldings ?? [];
  if (holdings.length) {
    lines.push(
      "## Top Holdings",
      "| Token | Chain | Value | Share |",
      "| --- | --- | ---: | ---: |",
      ...holdings.map(
        (h) => `| ${h.symbol ?? "–"} | ${h.chain ?? "–"} | ${usd(h.valueUsd)} | ${pct(h.portfolioPct)} |`,
      ),
    );
  }
  if (notes.length) lines.push("## Notes", ...notes.map((n) => `- ${n}`));
  lines.push("", "_Research data only, not financial advice._");
  return lines.join("\n");
}

export function TraderReportDetail({ handle }: { handle: string }) {
  const { data, isLoading, error, revalidate } = useTool<TraderReport>("stalkchain_fomo_trader_report", {
    trader: handle,
  });
  const r = data?.data;
  const id = r?.identity;
  const wallets = [...walletList(id?.wallets?.solana), ...walletList(id?.wallets?.evm)];

  if (error && !r) {
    return (
      <Detail
        navigationTitle={`@${handle}`}
        markdown={`# ${errorTitle(error, `Could not load @${handle}`)}\n\n${error.message}`}
        actions={<ErrorActions error={error} onRetry={revalidate} />}
      />
    );
  }

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={`@${handle}`}
      markdown={r ? buildMarkdown(handle, r, data?.notes ?? []) : ""}
      metadata={
        r ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title="PnL (All Time)" text={usd(id?.pnlUsd, { sign: true })} />
            <Detail.Metadata.Label title="Volume" text={usd(id?.volumeUsd)} />
            <Detail.Metadata.Label title="Trades" text={num(id?.trades)} />
            <Detail.Metadata.Label title="Followers" text={num(id?.followers)} />
            <Detail.Metadata.Label
              title="Account Age"
              text={
                id?.accountAgeDays === null || id?.accountAgeDays === undefined ? "–" : `${num(id.accountAgeDays)} days`
              }
            />
            <Detail.Metadata.Separator />
            <Detail.Metadata.Label title="Portfolio Value" text={usd(r.portfolio?.totalValueUsd)} />
            <Detail.Metadata.Label title="Open Positions" text={num(r.portfolio?.positions)} />
            <Detail.Metadata.Label title="Top-5 Concentration" text={pct(r.portfolio?.top5ConcentrationPct)} />
            {wallets.length > 0 && (
              <Detail.Metadata.TagList title="Wallets">
                {wallets.map((w) => (
                  <Detail.Metadata.TagList.Item key={w} text={short(w)} />
                ))}
              </Detail.Metadata.TagList>
            )}
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Handle" content={handle} />
          {wallets.map((w) => (
            <Action.CopyToClipboard key={w} title={`Copy Wallet ${short(w)}`} content={w} />
          ))}
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={revalidate}
          />
        </ActionPanel>
      }
    />
  );
}
