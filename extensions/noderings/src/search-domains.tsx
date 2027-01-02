import { Action, ActionPanel, Color, Icon, List, Toast, openExtensionPreferences, showToast } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import {
  CONSOLE_BASE_URL,
  DomainAvailability,
  DomainSearchResult,
  TldCategory,
  TldPrice,
  checkDomains,
  hasApiToken,
  listTldPrices,
  searchDomains,
} from "./api/client";

type FilterValue = "FEATURED" | "ALL" | TldCategory;

const CATEGORY_OPTIONS: { title: string; value: FilterValue }[] = [
  { title: "Featured TLDs", value: "FEATURED" },
  { title: "All Popular TLDs", value: "ALL" },
  { title: "Generic (.com, .net, .org)", value: "TLD_CATEGORY_GENERIC" },
  { title: "Tech (.dev, .io, .app, .ai)", value: "TLD_CATEGORY_TECH" },
  { title: "Country Code", value: "TLD_CATEGORY_COUNTRY" },
  { title: "Business", value: "TLD_CATEGORY_BUSINESS" },
  { title: "Creative", value: "TLD_CATEGORY_CREATIVE" },
  { title: "Community", value: "TLD_CATEGORY_COMMUNITY" },
];

function formatPrice(amount?: string, currency = "USD"): string {
  if (!amount) {
    return "—";
  }
  const symbol = currency === "USD" ? "$" : `${currency} `;
  return `${symbol}${amount}/yr`;
}

function availabilityTag(availability?: DomainAvailability): { value: string; color: Color; icon: Icon } {
  switch (availability) {
    case "DOMAIN_AVAILABILITY_AVAILABLE":
      return { value: "Available", color: Color.Green, icon: Icon.CheckCircle };
    case "DOMAIN_AVAILABILITY_TAKEN":
      return { value: "Taken", color: Color.Red, icon: Icon.XMarkCircle };
    case "DOMAIN_AVAILABILITY_PREMIUM":
      return { value: "Premium", color: Color.Purple, icon: Icon.Star };
    case "DOMAIN_AVAILABILITY_RESERVED":
      return { value: "Reserved", color: Color.Orange, icon: Icon.Lock };
    case "DOMAIN_AVAILABILITY_UNSUPPORTED":
      return { value: "Unsupported", color: Color.SecondaryText, icon: Icon.MinusCircle };
    case "DOMAIN_AVAILABILITY_BLOCKED":
      return { value: "Blocked", color: Color.Red, icon: Icon.ExclamationMark };
    case "DOMAIN_AVAILABILITY_INVALID":
      return { value: "Invalid", color: Color.Orange, icon: Icon.Warning };
    default:
      return { value: "Unknown", color: Color.SecondaryText, icon: Icon.QuestionMarkCircle };
  }
}

function formatCategoryLabel(category?: TldCategory): string {
  if (!category || category === "TLD_CATEGORY_UNSPECIFIED") {
    return "General";
  }
  return category
    .replace("TLD_CATEGORY_", "")
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
}

export default function SearchDomainsCommand() {
  const [filter, setFilter] = useState<FilterValue>("FEATURED");
  const [searchText, setSearchText] = useState("");
  const [liveResults, setLiveResults] = useState<DomainSearchResult[]>([]);
  const [liveQuery, setLiveQuery] = useState("");
  const [isCheckingLive, setIsCheckingLive] = useState(false);

  const tokenConfigured = hasApiToken();

  const { data, isLoading, revalidate } = useCachedPromise(
    async (selectedFilter: FilterValue) => {
      if (selectedFilter === "FEATURED") {
        return listTldPrices({ featuredOnly: true, page: 1, pageSize: 100 });
      }
      if (selectedFilter === "ALL") {
        return listTldPrices({ page: 1, pageSize: 100 });
      }
      return listTldPrices({ category: selectedFilter, page: 1, pageSize: 100 });
    },
    [filter],
    { keepPreviousData: true },
  );

  const filteredTlds = useMemo(() => {
    const tlds = data?.tlds ?? [];
    const q = searchText.trim().toLowerCase();
    if (!q) {
      return tlds;
    }
    const cleanTld = q.includes(".") ? q.slice(q.lastIndexOf(".") + 1) : q;
    return tlds.filter((item) => item.tld.toLowerCase().includes(cleanTld) || `.${item.tld}`.includes(q));
  }, [data?.tlds, searchText]);

  async function runLiveAvailabilityCheck(queryToRun: string) {
    const trimmed = queryToRun.trim().toLowerCase();
    if (!trimmed) {
      return;
    }
    if (!tokenConfigured) {
      await showToast({
        style: Toast.Style.Failure,
        title: "API Token Required",
        message: "Add a NodeRings API Token in Extension Preferences for live availability checks.",
        primaryAction: {
          title: "Open Preferences",
          onAction: () => {
            openExtensionPreferences();
          },
        },
      });
      return;
    }

    setIsCheckingLive(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: `Checking ${trimmed}...` });
    try {
      const searchRes = await searchDomains(trimmed, true);
      let results = searchRes.results ?? [];
      if (results.length === 0 && trimmed.includes(".")) {
        const checkRes = await checkDomains([trimmed]);
        results = checkRes.results ?? [];
      }
      setLiveResults(results);
      setLiveQuery(trimmed);
      toast.style = Toast.Style.Success;
      toast.title = `Found ${results.length} domain result${results.length === 1 ? "" : "s"}`;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Domain check failed";
      toast.message = error instanceof Error ? error.message : String(error);
    } finally {
      setIsCheckingLive(false);
    }
  }

  const trimmedQuery = searchText.trim().toLowerCase();

  return (
    <List
      isLoading={isLoading || isCheckingLive}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Filter TLDs (e.g. .com, .dev) or enter a domain name to check availability..."
      throttle
      searchBarAccessory={
        <List.Dropdown tooltip="Filter TLD Category" value={filter} onChange={(v) => setFilter(v as FilterValue)}>
          {CATEGORY_OPTIONS.map((opt) => (
            <List.Dropdown.Item key={opt.value} title={opt.title} value={opt.value} />
          ))}
        </List.Dropdown>
      }
    >
      {trimmedQuery.length >= 2 && (
        <List.Section title="Domain Availability Check">
          <List.Item
            icon={Icon.MagnifyingGlass}
            title={`Check live availability for "${trimmedQuery}"`}
            subtitle={tokenConfigured ? "Query NodeRings Registrar API" : "Opens noderings.com or configure API Token"}
            actions={
              <ActionPanel>
                {tokenConfigured ? (
                  <Action
                    title="Check Availability"
                    icon={Icon.MagnifyingGlass}
                    onAction={() => runLiveAvailabilityCheck(trimmedQuery)}
                  />
                ) : (
                  <Action.OpenInBrowser
                    title="Check on NodeRings"
                    url={`${CONSOLE_BASE_URL}/domains/search?q=${encodeURIComponent(trimmedQuery)}`}
                  />
                )}
                <Action.OpenInBrowser
                  title="Open Search on NodeRings"
                  url={`${CONSOLE_BASE_URL}/domains/search?q=${encodeURIComponent(trimmedQuery)}`}
                />
                {!tokenConfigured && (
                  <Action title="Configure API Token" icon={Icon.Key} onAction={openExtensionPreferences} />
                )}
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {liveResults.length > 0 && (
        <List.Section title={`Live Availability Results for "${liveQuery}"`}>
          {liveResults.map((result) => {
            const badge = availabilityTag(result.availability);
            return (
              <List.Item
                key={result.name}
                icon={{ source: badge.icon, tintColor: badge.color }}
                title={result.name}
                subtitle={result.reason || (result.exactMatch ? "Exact match" : result.suggestion ? "Suggestion" : "")}
                accessories={[
                  { tag: { value: badge.value, color: badge.color } },
                  ...(result.firstYearPrice
                    ? [{ text: `Reg ${formatPrice(result.firstYearPrice, result.currency)}` }]
                    : []),
                  ...(result.renewalPrice
                    ? [{ text: `Renew ${formatPrice(result.renewalPrice, result.currency)}` }]
                    : []),
                ]}
                actions={
                  <ActionPanel>
                    <Action.OpenInBrowser
                      title="Register on NodeRings"
                      url={`${CONSOLE_BASE_URL}/domains/search?q=${encodeURIComponent(result.name)}`}
                    />
                    <Action.CopyToClipboard title="Copy Domain Name" content={result.name} />
                    <Action
                      title="Clear Live Results"
                      icon={Icon.Trash}
                      onAction={() => {
                        setLiveResults([]);
                        setLiveQuery("");
                      }}
                    />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}

      <List.Section
        title="Public TLD Pricing"
        subtitle={data?.totalCount ? `Showing ${filteredTlds.length} of ${data.totalCount} TLDs` : undefined}
      >
        {filteredTlds.map((tld: TldPrice) => (
          <List.Item
            key={tld.tld}
            icon={Icon.Globe}
            title={`.${tld.tld}`}
            subtitle={formatCategoryLabel(tld.category)}
            accessories={[
              ...(tld.isPromotion ? [{ tag: { value: "Promo", color: Color.Green } }] : []),
              ...(tld.dnssecAllowed ? [{ tag: { value: "DNSSEC", color: Color.Blue } }] : []),
              ...(tld.privacyAllowed
                ? [
                    {
                      text: tld.privacyPrice ? `Privacy ${formatPrice(tld.privacyPrice, tld.currency)}` : "Privacy",
                      tooltip: "WHOIS privacy add-on",
                    },
                  ]
                : []),
              {
                text: `Reg ${formatPrice(tld.registerPrice, tld.currency)}`,
                tooltip: `Renew ${formatPrice(tld.renewPrice, tld.currency)} • Transfer ${formatPrice(tld.transferPrice, tld.currency)}`,
              },
            ]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser
                  title={`Search .${tld.tld} on NodeRings`}
                  url={`${CONSOLE_BASE_URL}/domains/search?q=${encodeURIComponent(
                    trimmedQuery && !trimmedQuery.includes(".") ? `${trimmedQuery}.${tld.tld}` : `.${tld.tld}`,
                  )}`}
                />
                {trimmedQuery && !trimmedQuery.includes(".") && tokenConfigured && (
                  <Action
                    title={`Check ${trimmedQuery}.${tld.tld}`}
                    icon={Icon.MagnifyingGlass}
                    onAction={() => runLiveAvailabilityCheck(`${trimmedQuery}.${tld.tld}`)}
                  />
                )}
                <Action.CopyToClipboard
                  title="Copy TLD Pricing"
                  content={`.${tld.tld}: Register ${formatPrice(tld.registerPrice, tld.currency)}, Renew ${formatPrice(tld.renewPrice, tld.currency)}, Transfer ${formatPrice(tld.transferPrice, tld.currency)}`}
                />
                <Action.OpenInBrowser title="Open Full TLD Price List" url={`${CONSOLE_BASE_URL}/domains/pricing`} />
                <Action title="Refresh Pricing" icon={Icon.ArrowClockwise} onAction={revalidate} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
