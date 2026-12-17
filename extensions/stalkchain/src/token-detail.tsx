import { Action, ActionPanel, Color, Detail, Icon, Keyboard } from "@raycast/api";
import { useTool } from "./api";
import { ErrorActions, errorTitle } from "./error-actions";
import { compactUsd, num, pct, short, usd, yesNo } from "./format";

interface LaunchGroup {
  wallets?: string[];
  boughtPercent?: number | null;
  heldNowPercent?: number | null;
}

interface TokenOnchain {
  mint: string;
  name?: string | null;
  symbol?: string | null;
  imageUrl?: string | null;
  holdersTotal?: number | null;
  supply?: number | null;
  lpBurnedPercent?: number | null;
  mainPoolMarket?: string | null;
  mintAuthorityActive?: boolean;
  freezeAuthorityActive?: boolean;
  deployer?: string | null;
  createdAt?: string | null;
  ageDays?: number | null;
  priceUsd?: number | null;
  marketCapUsd?: number | null;
  fdvUsd?: number | null;
  marketCapBasis?: string | null;
  liquidityUsd?: number | null;
  concentration?: { top10Percent?: number | null; devPercent?: number | null };
  launch?: {
    source?: "chain" | "provider";
    devBuyPercent?: number | null;
    bundle?: LaunchGroup;
    snipers?: LaunchGroup;
    sniperCount?: number | null;
    sniperPercent?: number | null;
    insiderCount?: number | null;
    insiderPercent?: number | null;
  };
  risk?: {
    score?: number | null;
    rugged?: boolean;
    verified?: boolean;
    flags?: Array<{ name?: string; level?: string; description?: string }>;
  };
  priceChangePercent?: Record<string, number | null>;
}

function AuthorityTag({ title, active }: { title: string; active: boolean | undefined }) {
  return (
    <Detail.Metadata.TagList title={title}>
      {active === undefined ? (
        <Detail.Metadata.TagList.Item text="Unknown" />
      ) : (
        <Detail.Metadata.TagList.Item text={active ? "Active" : "Revoked"} color={active ? Color.Red : Color.Green} />
      )}
    </Detail.Metadata.TagList>
  );
}

function buildMarkdown(t: TokenOnchain, notes: string[]): string {
  const title = [t.name, t.symbol ? `($${t.symbol})` : null].filter(Boolean).join(" ") || short(t.mint);
  const lines: string[] = [`# ${title}`];
  if (t.risk?.rugged) lines.push("> **Flagged as rugged.**");
  if (notes.length) {
    lines.push("## Warnings", ...notes.map((n) => `- ${n}`));
  }
  const flags = t.risk?.flags ?? [];
  if (flags.length) {
    lines.push(
      "## Risk Flags",
      ...flags.map((f) => `- **${f.name ?? "Risk"}**${f.level ? ` (${f.level})` : ""}: ${f.description ?? ""}`),
    );
  }
  const launch = t.launch;
  if (launch) {
    lines.push("## Launch");
    if (launch.source === "chain") {
      lines.push(
        `- Developer bought ${pct(launch.devBuyPercent)} of supply at launch`,
        `- Launch bundle: ${launch.bundle?.wallets?.length ?? 0} wallets bought ${pct(launch.bundle?.boughtPercent)}, hold ${pct(launch.bundle?.heldNowPercent)} now`,
        `- Snipers: ${launch.snipers?.wallets?.length ?? 0} wallets bought ${pct(launch.snipers?.boughtPercent)}, hold ${pct(launch.snipers?.heldNowPercent)} now`,
      );
    } else {
      lines.push(`- Snipers: ${num(launch.sniperCount)} holding ${pct(launch.sniperPercent)}`);
    }
    lines.push(`- Insiders: ${num(launch.insiderCount)} holding ${pct(launch.insiderPercent)}`);
  }
  const changes = Object.entries(t.priceChangePercent ?? {}).filter(([, v]) => v !== null && v !== undefined);
  if (changes.length) {
    lines.push(
      "## Price Change",
      "| Window | Change |",
      "| --- | --- |",
      ...changes.map(([w, v]) => `| ${w} | ${pct(v)} |`),
    );
  }
  lines.push("", "_Research data only, not financial advice._");
  return lines.join("\n");
}

export function TokenDetail({ mint, nested = false }: { mint: string; nested?: boolean }) {
  const { data, isLoading, error, revalidate } = useTool<TokenOnchain>("stalkchain_token_onchain", { token: mint });
  const t = data?.data;

  if (error && !t) {
    return (
      <Detail
        markdown={`# ${errorTitle(error, "Could not load this token")}\n\n${error.message}`}
        actions={<ErrorActions error={error} onRetry={revalidate} />}
      />
    );
  }

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={nested ? short(mint) : undefined}
      markdown={t ? buildMarkdown(t, data?.notes ?? []) : ""}
      metadata={
        t ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Holders" text={num(t.holdersTotal)} />
            <Detail.Metadata.Label title="Top-10 Concentration" text={pct(t.concentration?.top10Percent)} />
            <Detail.Metadata.Label title="Developer Holding" text={pct(t.concentration?.devPercent)} />
            <Detail.Metadata.Label
              title="LP Burned"
              text={t.lpBurnedPercent === null || t.lpBurnedPercent === undefined ? "n/a" : pct(t.lpBurnedPercent)}
            />
            <AuthorityTag title="Mint Authority" active={t.mintAuthorityActive} />
            <AuthorityTag title="Freeze Authority" active={t.freezeAuthorityActive} />
            <Detail.Metadata.Label title="Risk Score" text={num(t.risk?.score)} />
            <Detail.Metadata.Label title="Rugged" text={yesNo(t.risk?.rugged)} />
            <Detail.Metadata.Label title="Jupiter Verified" text={yesNo(t.risk?.verified)} />
            <Detail.Metadata.Separator />
            <Detail.Metadata.Label title="Price" text={usd(t.priceUsd)} />
            <Detail.Metadata.Label
              title="Market Cap"
              text={`${compactUsd(t.marketCapUsd)}${t.marketCapBasis ? ` (${t.marketCapBasis})` : ""}`}
            />
            <Detail.Metadata.Label title="FDV" text={compactUsd(t.fdvUsd)} />
            <Detail.Metadata.Label title="Liquidity" text={compactUsd(t.liquidityUsd)} />
            {t.mainPoolMarket && <Detail.Metadata.Label title="Main Pool" text={t.mainPoolMarket} />}
            <Detail.Metadata.Separator />
            <Detail.Metadata.Label title="Deployer" text={short(t.deployer)} />
            <Detail.Metadata.Label
              title="Age"
              text={t.ageDays === null || t.ageDays === undefined ? "–" : `${num(t.ageDays)} days`}
            />
            <Detail.Metadata.Link title="Mint" text={short(t.mint)} target={`https://solscan.io/token/${t.mint}`} />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Mint Address" content={mint} />
          {t?.deployer && <Action.CopyToClipboard title="Copy Deployer Address" content={t.deployer} />}
          <Action.OpenInBrowser title="Open in Solscan" url={`https://solscan.io/token/${mint}`} />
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
