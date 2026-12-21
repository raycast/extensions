import { Action, ActionPanel, Color, Icon, List, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { callTool, Coin, pct, tag, usd } from "./api";
import { ErrorEmpty } from "./error-view";

export default function Command() {
  const { data, isLoading, error, revalidate } = usePromise(() =>
    callTool<{ coins: Coin[] }>("get_crypto_prices", { limit: 100 }),
  );
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter by name or ticker">
      {error && !data ? <ErrorEmpty error={error} retry={revalidate} /> : null}
      {(data?.coins || []).map((c, i) => (
        <List.Item
          key={c.symbol}
          title={c.symbol}
          subtitle={c.name}
          keywords={[c.name]}
          accessories={[
            { text: usd(c.price_usd) },
            {
              tag: { value: pct(c.change_24h_pct), color: c.change_24h_pct >= 0 ? Color.Green : Color.Red },
              tooltip: "24h",
            },
            {
              text: { value: pct(c.change_7d_pct), color: c.change_7d_pct >= 0 ? Color.Green : Color.Red },
              tooltip: "7d",
            },
            { text: `#${i + 1}` },
          ]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Chart" url={tag(c.url, "prices")} />
              <Action.CopyToClipboard title="Copy Price" content={String(c.price_usd)} />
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
