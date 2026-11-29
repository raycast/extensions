import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { CouponListView } from "./components/CouponListView";
import { detectShopContext } from "./lib/context";
import { normalizeDomain } from "./lib/domain";
import { DetectedContext } from "./lib/types";

export default function CurrentTabCouponsCommand() {
  const [context, setContext] = useState<DetectedContext | null>(null);
  const [manualDomain, setManualDomain] = useState<string | null>(null);
  const [searchText, setSearchText] = useState("");
  const [isDetecting, setIsDetecting] = useState(true);

  const detect = useCallback(async () => {
    setIsDetecting(true);
    const detected = await detectShopContext();
    setContext(detected);
    setIsDetecting(false);
  }, []);

  useEffect(() => {
    detect();
  }, [detect]);

  const activeDomain = manualDomain || context?.domain || null;

  if (activeDomain) {
    const sourceHint = manualDomain
      ? undefined
      : context?.source === "browser"
        ? context.browserName || "Browser Tab"
        : "Clipboard";

    return (
      <CouponListView
        domain={activeDomain}
        sourceHint={sourceHint}
        onChangeDomain={() => {
          setManualDomain(null);
          setContext(null);
        }}
      />
    );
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
              <Action title="Show Coupons" icon={Icon.Tag} onAction={() => setManualDomain(typedDomain)} />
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
              <Action title="Detect Again" icon={Icon.ArrowClockwise} onAction={detect} />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
