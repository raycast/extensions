import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  getPreferenceValues,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { CouponListView } from "./components/CouponListView";
import { ReportCouponForm } from "./components/ReportCouponForm";
import { searchStores } from "./lib/api";
import { detectShopContext } from "./lib/context";
import { getPricescoutWebUrl, getStoreIcon, normalizeDomain } from "./lib/domain";
import { useSavedShops } from "./lib/storage";

export default function SearchCouponsCommand(props: LaunchProps<{ arguments: Arguments.SearchCoupons }>) {
  const initialArg = props.arguments?.domain?.trim() || "";
  const directDomain = useMemo(() => (initialArg ? normalizeDomain(initialArg) : null), [initialArg]);

  const [searchText, setSearchText] = useState(directDomain ? "" : initialArg);
  const prefs = getPreferenceValues<Preferences>();
  const autoDetect = prefs.autoDetectContext !== false;

  const {
    pinnedShops,
    recentShops,
    isLoading: isLoadingStorage,
    togglePinnedShop,
    removeRecentShop,
    clearRecentShops,
  } = useSavedShops();

  const { data: detected, isLoading: isDetecting } = usePromise(detectShopContext, [], {
    execute: autoDetect && !directDomain,
  });

  const trimmedQuery = searchText.trim();
  const {
    data: storeResults,
    isLoading: isSearching,
    error: searchError,
    revalidate: revalidateStores,
  } = usePromise(
    async (query: string) => {
      const res = await searchStores(query);
      return res.stores || [];
    },
    [trimmedQuery],
    {
      execute: !directDomain && trimmedQuery.length >= 2,
    },
  );

  if (directDomain) {
    return <CouponListView domain={directDomain} isRoot />;
  }

  const suggestions = trimmedQuery.length >= 2 ? storeResults || [] : [];
  const typedDomain = normalizeDomain(searchText);
  const pinnedDomains = new Set(pinnedShops.map((s) => s.domain));
  const filteredRecent = recentShops.filter((s) => !pinnedDomains.has(s.domain));

  async function handleTogglePin(shop: { domain: string; name: string; logo?: string | null; couponCount?: number }) {
    const pinned = await togglePinnedShop(shop);
    await showToast({
      style: Toast.Style.Success,
      title: pinned ? `Pinned ${shop.name}` : `Unpinned ${shop.name}`,
    });
  }

  async function handleRemoveRecent(domain: string, name: string) {
    const confirmed = await confirmAlert({
      title: "Remove Recent Store?",
      message: `Remove ${name} (${domain}) from your recent stores?`,
      primaryAction: {
        title: "Remove",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;
    await removeRecentShop(domain);
    await showToast({ style: Toast.Style.Success, title: `Removed ${name}` });
  }

  async function handleClearRecent() {
    const confirmed = await confirmAlert({
      title: "Clear All Recent Stores?",
      message: "This will permanently remove your recent store history.",
      primaryAction: {
        title: "Clear History",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;
    await clearRecentShops();
    await showToast({ style: Toast.Style.Success, title: "Cleared Recent Stores" });
  }

  const hasQuery = trimmedQuery.length > 0;
  const listLoading = hasQuery ? isSearching : isLoadingStorage || isDetecting;

  return (
    <List
      isLoading={listLoading}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      throttle
      searchBarPlaceholder="Enter domain or store name (e.g. example.com)…"
    >
      {hasQuery ? (
        <>
          {typedDomain && (
            <List.Section title="Direct Domain">
              <List.Item
                key={`direct-${typedDomain}`}
                icon={getStoreIcon(typedDomain)}
                title={typedDomain}
                subtitle="Load coupons directly"
                accessories={[{ tag: { value: "Enter ↵", color: Color.Green } }]}
                actions={
                  <ActionPanel>
                    <Action.Push
                      title="Show Coupons"
                      icon={Icon.Tag}
                      target={<CouponListView domain={typedDomain} />}
                    />
                    <Action.OpenInBrowser
                      title="Open on Pricescout"
                      url={getPricescoutWebUrl(typedDomain)}
                      shortcut={Keyboard.Shortcut.Common.OpenWith}
                    />
                    <Action.Push
                      title="Submit Coupon"
                      icon={Icon.PlusCircle}
                      shortcut={Keyboard.Shortcut.Common.New}
                      target={<ReportCouponForm initialDomain={typedDomain} />}
                    />
                  </ActionPanel>
                }
              />
            </List.Section>
          )}
          {suggestions.length > 0 && (
            <List.Section title="Store Suggestions" subtitle={`${suggestions.length}`}>
              {suggestions
                .filter((s) => s.domain !== typedDomain)
                .map((store) => (
                  <List.Item
                    key={store.domain}
                    icon={getStoreIcon(store.domain, store.logo)}
                    title={store.name || store.domain}
                    subtitle={store.domain}
                    accessories={
                      store.coupons != null && store.coupons > 0
                        ? [{ tag: { value: `${store.coupons} Coupons`, color: Color.Green } }]
                        : undefined
                    }
                    actions={
                      <ActionPanel>
                        <Action.Push
                          title="Show Coupons"
                          icon={Icon.Tag}
                          target={<CouponListView domain={store.domain} initialStoreName={store.name} />}
                        />
                        <Action
                          title={pinnedDomains.has(store.domain) ? "Unpin Store" : "Pin Store"}
                          icon={pinnedDomains.has(store.domain) ? Icon.PinDisabled : Icon.Pin}
                          shortcut={Keyboard.Shortcut.Common.Pin}
                          onAction={() =>
                            handleTogglePin({
                              domain: store.domain,
                              name: store.name || store.domain,
                              logo: store.logo,
                              couponCount: store.coupons ?? undefined,
                            })
                          }
                        />
                        <Action.OpenInBrowser
                          title="Open Store in Browser"
                          url={`https://${store.domain}`}
                          shortcut={Keyboard.Shortcut.Common.Open}
                        />
                        <Action.Push
                          title="Submit Coupon"
                          icon={Icon.PlusCircle}
                          shortcut={Keyboard.Shortcut.Common.New}
                          target={<ReportCouponForm initialDomain={store.domain} />}
                        />
                      </ActionPanel>
                    }
                  />
                ))}
            </List.Section>
          )}
          {!isSearching && !typedDomain && searchError && (
            <List.EmptyView
              icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
              title="Could Not Search Stores"
              description={searchError.message}
              actions={
                <ActionPanel>
                  <Action title="Retry Search" icon={Icon.ArrowClockwise} onAction={revalidateStores} />
                </ActionPanel>
              }
            />
          )}
          {!isSearching && !typedDomain && !searchError && suggestions.length === 0 && (
            <List.EmptyView
              icon={Icon.MagnifyingGlass}
              title="No Stores Found"
              description="Enter a full domain (e.g. example.com) to search for coupons directly."
            />
          )}
        </>
      ) : (
        <>
          {detected && (
            <List.Section title="Detected">
              <List.Item
                key={`detected-${detected.domain}`}
                icon={getStoreIcon(detected.domain)}
                title={detected.domain}
                subtitle="Load coupons immediately"
                accessories={[
                  {
                    tag: {
                      value: detected.source === "browser" ? detected.browserName || "Browser Tab" : "Clipboard",
                      color: Color.Blue,
                    },
                  },
                ]}
                actions={
                  <ActionPanel>
                    <Action.Push
                      title="Show Coupons"
                      icon={Icon.Bolt}
                      target={<CouponListView domain={detected.domain} />}
                    />
                    <Action.OpenInBrowser
                      title="Open on Pricescout"
                      url={getPricescoutWebUrl(detected.domain)}
                      shortcut={Keyboard.Shortcut.Common.OpenWith}
                    />
                    <Action.Push
                      title="Submit Coupon"
                      icon={Icon.PlusCircle}
                      shortcut={Keyboard.Shortcut.Common.New}
                      target={<ReportCouponForm initialDomain={detected.domain} />}
                    />
                  </ActionPanel>
                }
              />
            </List.Section>
          )}

          {pinnedShops.length > 0 && (
            <List.Section title="Favorites" subtitle={`${pinnedShops.length}`}>
              {pinnedShops.map((shop) => (
                <List.Item
                  key={`pin-${shop.domain}`}
                  icon={getStoreIcon(shop.domain, shop.logo)}
                  title={shop.name}
                  subtitle={shop.domain}
                  accessories={[
                    ...(shop.couponCount != null
                      ? [{ tag: { value: `${shop.couponCount} Coupons`, color: Color.Green } }]
                      : []),
                    { icon: { source: Icon.Pin, tintColor: Color.Yellow } },
                  ]}
                  actions={
                    <ActionPanel>
                      <Action.Push
                        title="Show Coupons"
                        icon={Icon.Tag}
                        target={<CouponListView domain={shop.domain} initialStoreName={shop.name} />}
                      />
                      <Action
                        title="Unpin Store"
                        icon={Icon.PinDisabled}
                        shortcut={Keyboard.Shortcut.Common.Pin}
                        onAction={() => handleTogglePin(shop)}
                      />
                      <Action.OpenInBrowser
                        title="Open Store in Browser"
                        url={`https://${shop.domain}`}
                        shortcut={Keyboard.Shortcut.Common.Open}
                      />
                      <Action.Push
                        title="Submit Coupon"
                        icon={Icon.PlusCircle}
                        shortcut={Keyboard.Shortcut.Common.New}
                        target={<ReportCouponForm initialDomain={shop.domain} />}
                      />
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          )}

          {filteredRecent.length > 0 && (
            <List.Section title="Recent Stores" subtitle={`${filteredRecent.length}`}>
              {filteredRecent.map((shop) => (
                <List.Item
                  key={`recent-${shop.domain}`}
                  icon={getStoreIcon(shop.domain, shop.logo)}
                  title={shop.name}
                  subtitle={shop.domain}
                  accessories={
                    shop.couponCount != null
                      ? [{ tag: { value: `${shop.couponCount} Coupons`, color: Color.SecondaryText } }]
                      : undefined
                  }
                  actions={
                    <ActionPanel>
                      <Action.Push
                        title="Show Coupons"
                        icon={Icon.Tag}
                        target={<CouponListView domain={shop.domain} initialStoreName={shop.name} />}
                      />
                      <Action
                        title="Pin Store"
                        icon={Icon.Pin}
                        shortcut={Keyboard.Shortcut.Common.Pin}
                        onAction={() => handleTogglePin(shop)}
                      />
                      <Action.OpenInBrowser
                        title="Open Store in Browser"
                        url={`https://${shop.domain}`}
                        shortcut={Keyboard.Shortcut.Common.Open}
                      />
                      <Action
                        title="Remove from Recent"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        shortcut={Keyboard.Shortcut.Common.Remove}
                        onAction={() => handleRemoveRecent(shop.domain, shop.name)}
                      />
                      <Action
                        title="Clear Recent Stores"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        shortcut={Keyboard.Shortcut.Common.RemoveAll}
                        onAction={handleClearRecent}
                      />
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          )}

          {!listLoading && !detected && pinnedShops.length === 0 && filteredRecent.length === 0 && (
            <List.EmptyView
              icon={{ source: "extension-icon.png" }}
              title="Coupons by Pricescout"
              description="Enter any domain or store name (e.g. example.com) to find working coupon codes instantly."
              actions={
                <ActionPanel>
                  <Action.Push title="Submit New Coupon" icon={Icon.PlusCircle} target={<ReportCouponForm />} />
                </ActionPanel>
              }
            />
          )}
        </>
      )}
    </List>
  );
}
