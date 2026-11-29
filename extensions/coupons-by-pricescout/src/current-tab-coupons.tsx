import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { CouponListView } from "./components/CouponListView";
import { detectShopContext } from "./lib/context";
import { normalizeDomain } from "./lib/domain";

export default function CurrentTabCouponsCommand() {
  const [searchText, setSearchText] = useState("");
  const { data: context, isLoading: isDetecting, revalidate } = usePromise(detectShopContext);

  if (context?.domain) {
    const sourceHint = context.source === "browser" ? context.browserName || "Browser Tab" : "Clipboard";
    return <CouponListView domain={context.domain} sourceHint={sourceHint} isRoot />;
  }

  const typedDomain = normalizeDomain(searchText);

  return (
    <List
      isLoading={isDetecting}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Enter domain (e.g. example.com)…"
    >
      {typedDomain ? (
        <List.Item
          icon={{ source: Icon.Globe, tintColor: Color.Green }}
          title={typedDomain}
          subtitle="Load coupons directly"
          accessories={[{ tag: { value: "Enter ↵", color: Color.Green } }]}
          actions={
            <ActionPanel>
              <Action.Push title="Show Coupons" icon={Icon.Tag} target={<CouponListView domain={typedDomain} />} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Globe}
          title={isDetecting ? "Detecting Active Browser Tab…" : "No Active Store Tab Detected"}
          description="Open an online store in your browser, copy a URL, or type a domain above."
          actions={
            <ActionPanel>
              <Action title="Detect Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
