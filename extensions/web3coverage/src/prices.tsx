import { Action, ActionPanel, Color, Icon, List, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { callTool, Coin, pct, tag, usd } from "./api";

export default function Command() {
  const { data, isLoading, revalidate } = usePromise(() =>
    callTool<{ coins: Coin[] }>("get_crypto_prices", { limit: 100 }),
  );
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter by name or ticker">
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
