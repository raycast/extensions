import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  Image,
  Keyboard,
  LaunchProps,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { useEffect, useMemo, useState } from "react";
import { CouponListView } from "./components/CouponListView";
import { ReportCouponForm } from "./components/ReportCouponForm";
import { searchStores } from "./lib/api";
import { detectShopContext } from "./lib/context";
import { getFaviconUrl, getPricescoutWebUrl, normalizeDomain } from "./lib/domain";
import { clearRecentShops, getPinnedShops, getRecentShops, removeRecentShop, togglePinnedShop } from "./lib/storage";
import { DetectedContext, Preferences, SavedShop, StoreSuggestion } from "./lib/types";

interface SearchCouponsArguments {
  domain?: string;
}

export default function SearchCouponsCommand(props: LaunchProps<{ arguments: SearchCouponsArguments }>) {
  const initialArg = props.arguments?.domain?.trim() || "";
  const directDomain = useMemo(() => (initialArg ? normalizeDomain(initialArg) : null), [initialArg]);

  const [selectedDomain, setSelectedDomain] = useState<string | null>(directDomain);
  const [selectedName, setSelectedName] = useState<string | undefined>(undefined);
  const [searchText, setSearchText] = useState(directDomain ? "" : initialArg);
  const [suggestions, setSuggestions] = useState<StoreSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const [detected, setDetected] = useState<DetectedContext | null>(null);
  const [pinnedShops, setPinnedShops] = useState<SavedShop[]>([]);
  const [recentShops, setRecentShops] = useState<SavedShop[]>([]);

  const prefs = getPreferenceValues<Preferences>();
  const autoDetect = prefs.autoDetectContext !== false;

  useEffect(() => {
    let active = true;
    Promise.all([getPinnedShops(), getRecentShops()]).then(([pinned, recent]) => {
      if (!active) return;
      setPinnedShops(pinned);
      setRecentShops(recent);
    });

    if (autoDetect && !directDomain) {
      detectShopContext().then((ctx) => {
        if (active) setDetected(ctx);
      });
    }
    return () => {
      active = false;
    };
  }, [autoDetect, directDomain, selectedDomain]);

  useEffect(() => {
    const query = searchText.trim();
    if (query.length < 2) {
      setSuggestions([]);
      setIsSearching(false);
      return;
    }

    const controller = new AbortController();
    setIsSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await searchStores(query, controller.signal);
        setSuggestions(res.stores || []);
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          setSuggestions([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchText]);

  if (selectedDomain) {
    return (
      <CouponListView
        domain={selectedDomain}
        initialStoreName={selectedName}
        onChangeDomain={() => {
          setSelectedDomain(null);
          setSelectedName(undefined);
        }}
      />
    );
  }

  const typedDomain = normalizeDomain(searchText);
  const pinnedDomains = new Set(pinnedShops.map((s) => s.domain));
  const filteredRecent = recentShops.filter((s) => !pinnedDomains.has(s.domain));

  function openDomain(domain: string, name?: string) {
    setSelectedDomain(domain);
    setSelectedName(name);
  }

  async function handleTogglePin(shop: { domain: string; name: string; logo?: string | null; couponCount?: number }) {
    const res = await togglePinnedShop(shop);
    setPinnedShops(res.items);
    await showToast({
      style: Toast.Style.Success,
      title: res.pinned ? `Pinned ${shop.name}` : `Unpinned ${shop.name}`,
    });
  }

  async function handleRemoveRecent(domain: string) {
    const next = await removeRecentShop(domain);
    setRecentShops(next);
  }

  async function handleClearRecent() {
    await clearRecentShops();
    setRecentShops([]);
    await showToast({ style: Toast.Style.Success, title: "Cleared Recent Stores" });
  }

  function renderShopIcon(domain: string, logo?: string | null): Image.ImageLike {
    return {
      source: logo || getFaviconUrl(domain),
      fallback: Icon.Globe,
      mask: Image.Mask.RoundedRectangle,
    };
  }

  const hasQuery = searchText.trim().length > 0;

  return (
    <List
      isLoading={isSearching}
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
                icon={renderShopIcon(typedDomain)}
                title={typedDomain}
                subtitle="Load coupons directly"
                accessories={[{ tag: { value: "Enter ↵", color: Color.Green } }]}
                actions={
                  <ActionPanel>
                    <Action title="Show Coupons" icon={Icon.Tag} onAction={() => openDomain(typedDomain)} />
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
                    icon={renderShopIcon(store.domain, store.logo)}
                    title={store.name || store.domain}
                    subtitle={store.domain}
                    accessories={
                      store.coupons != null && store.coupons > 0
                        ? [{ tag: { value: `${store.coupons} Coupons`, color: Color.Green } }]
                        : undefined
                    }
                    actions={
                      <ActionPanel>
                        <Action
                          title="Show Coupons"
                          icon={Icon.Tag}
                          onAction={() => openDomain(store.domain, store.name)}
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
          {!isSearching && !typedDomain && suggestions.length === 0 && (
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
                icon={renderShopIcon(detected.domain)}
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
                    <Action title="Show Coupons" icon={Icon.Bolt} onAction={() => openDomain(detected.domain)} />
                    <Action.OpenInBrowser
                      title="Open on Pricescout"
                      url={getPricescoutWebUrl(detected.domain)}
                      shortcut={Keyboard.Shortcut.Common.OpenWith}
                    />
                    <Action.Push
                      title="Submit Coupon"
                      icon={Icon.PlusCircle}
                      shortcut={Keyboard.Shortcut.Common.New}
                      target={<ReportCouponForm initialDomain={detected.domain} initialUrl={detected.url} />}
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
                  icon={renderShopIcon(shop.domain, shop.logo)}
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
                      <Action
                        title="Show Coupons"
                        icon={Icon.Tag}
                        onAction={() => openDomain(shop.domain, shop.name)}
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
                  icon={renderShopIcon(shop.domain, shop.logo)}
                  title={shop.name}
                  subtitle={shop.domain}
                  accessories={
                    shop.couponCount != null
                      ? [{ tag: { value: `${shop.couponCount} Coupons`, color: Color.SecondaryText } }]
                      : undefined
                  }
                  actions={
                    <ActionPanel>
                      <Action
                        title="Show Coupons"
                        icon={Icon.Tag}
                        onAction={() => openDomain(shop.domain, shop.name)}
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
                        onAction={() => handleRemoveRecent(shop.domain)}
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

          {!detected && pinnedShops.length === 0 && filteredRecent.length === 0 && (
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
