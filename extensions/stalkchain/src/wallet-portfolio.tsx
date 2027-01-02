import { Action, ActionPanel, Icon, LaunchProps, List, Keyboard } from "@raycast/api";
import { useTool } from "./api";
import { ErrorActions, errorTitle } from "./error-actions";
import { TokenDetail } from "./token-detail";
import { EVM_ADDRESS, num, pct, SOLANA_ADDRESS, usd } from "./format";

interface Holding {
  chain: string;
  symbol: string;
  name?: string;
  tokenAddress?: string;
  isNative?: boolean;
  amount?: number;
  priceUsd?: number | null;
  valueUsd?: number | null;
  portfolioPct?: number | null;
}

interface Portfolio {
  wallet: string;
  totalValueUsd?: number;
  holdingCount?: number;
  byChain?: Array<{ chain: string; chainLabel?: string; valueUsd: number; tokens: number }>;
  holdings?: Holding[];
  failedChains?: Array<{ chain: string }>;
  partial?: boolean;
}

const EXPLORERS: Record<string, string> = {
  solana: "https://solscan.io/token/",
  ethereum: "https://etherscan.io/token/",
  base: "https://basescan.org/token/",
  bsc: "https://bscscan.com/token/",
};

export default function Command(props: LaunchProps<{ arguments: Arguments.WalletPortfolio }>) {
  const wallet = props.arguments.wallet.trim();
  const valid = EVM_ADDRESS.test(wallet) || SOLANA_ADDRESS.test(wallet);
  const { data, isLoading, error, revalidate } = useTool<Portfolio>(
    "stalkchain_wallet_portfolio",
    { wallet, minValueUsd: 1 },
    { execute: valid },
  );
  const p = data?.data;
  const holdings = [...(p?.holdings ?? [])].sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));
  const chains = (p?.byChain ?? []).filter((c) => c.tokens > 0).sort((a, b) => b.valueUsd - a.valueUsd);

  if (!valid) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Wallet}
          title="Not a wallet address"
          description="Enter a 0x… EVM address or a Solana address. No credits were spent."
        />
      </List>
    );
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter holdings by symbol or chain">
      {error && !p ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={errorTitle(error, "Could not load this wallet")}
          description={error.message}
          actions={<ErrorActions error={error} onRetry={revalidate} />}
        />
      ) : (
        <List.EmptyView icon={Icon.Wallet} title="No holdings found" description={data?.notes?.join(" ")} />
      )}
      {p && (
        <List.Section
          title={`Total ${usd(p.totalValueUsd)}`}
          subtitle={chains.map((c) => `${c.chainLabel ?? c.chain} ${usd(c.valueUsd)}`).join(" · ")}
        >
          {holdings.map((h, i) => {
            const explorer = h.tokenAddress && !h.isNative ? EXPLORERS[h.chain] : undefined;
            return (
              <List.Item
                key={`${h.chain}:${h.tokenAddress ?? h.symbol}:${i}`}
                icon={Icon.Coins}
                title={h.symbol}
                subtitle={h.name}
                keywords={[h.chain, h.name ?? ""]}
                accessories={[
                  { tag: h.chain },
                  { text: `${num(h.amount)}${h.priceUsd ? ` @ ${usd(h.priceUsd)}` : ""}` },
                  { text: h.valueUsd === null || h.valueUsd === undefined ? "No price" : usd(h.valueUsd) },
                  { text: pct(h.portfolioPct), tooltip: "Share of portfolio" },
                ]}
                actions={
                  <ActionPanel>
                    {h.chain === "solana" && h.tokenAddress && !h.isNative && (
                      <Action.Push
                        title="Check Token"
                        icon={Icon.Shield}
                        target={<TokenDetail mint={h.tokenAddress} nested />}
                      />
                    )}
                    {h.tokenAddress && <Action.CopyToClipboard title="Copy Token Address" content={h.tokenAddress} />}
                    <Action.CopyToClipboard title="Copy Wallet Address" content={wallet} />
                    {explorer && <Action.OpenInBrowser title="Open in Explorer" url={`${explorer}${h.tokenAddress}`} />}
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
          })}
        </List.Section>
      )}
    </List>
  );
}
