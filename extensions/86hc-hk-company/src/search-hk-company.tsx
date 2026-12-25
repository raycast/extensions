import { Action, ActionPanel, Color, Icon, List, openExtensionPreferences } from "@raycast/api";
import { useEffect, useState } from "react";
import { AnnualReturnDetailView } from "./components/AnnualReturnDetailView";
import { CompanyDetailView } from "./components/CompanyDetailView";
import { ApiError, searchCompanies } from "./lib/api";
import { DUE_DILIGENCE_HUB_URL, FREE_API_KEY_URL } from "./lib/constants";
import { extractIsoDate, isDissolvedStatus, normalizeCompanyInput, sanitizeStatutoryCrNo } from "./lib/normalizer";
import type { SearchCompanyItem } from "./lib/types";

export default function SearchHkCompanyCommand() {
  const [searchText, setSearchText] = useState("");
  const [items, setItems] = useState<SearchCompanyItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [quotaUrl, setQuotaUrl] = useState<string>(FREE_API_KEY_URL);
  const [usccNotice, setUsccNotice] = useState(false);

  useEffect(() => {
    const normalized = normalizeCompanyInput(searchText);
    if (normalized.query.length < 2) {
      setItems([]);
      setErrorMessage(null);
      setUsccNotice(false);
      setIsLoading(false);
      return;
    }

    if (normalized.isMainlandUscc) {
      setItems([]);
      setErrorMessage(null);
      setUsccNotice(true);
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    setErrorMessage(null);
    setUsccNotice(false);

    searchCompanies(normalized.query, 10, controller.signal)
      .then((res) => {
        setItems(res.companies || []);
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        if (err instanceof ApiError) {
          setErrorMessage(err.message);
          setQuotaUrl(err.topupUrl || err.freeApiKeyUrl || FREE_API_KEY_URL);
        } else {
          setErrorMessage(err instanceof Error ? err.message : "Search failed.");
        }
        setItems([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [searchText]);

  const trimmedQuery = searchText.trim();

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setSearchText}
      throttle
      searchBarPlaceholder="Enter HK company name, 8-digit BRN/UBI, or legacy CR No."
    >
      {usccNotice && (
        <List.EmptyView
          icon={Icon.Warning}
          title="Mainland China USCC Detected"
          description="86HC covers Hong Kong legal entities (Cap. 622 / Cap. 310), not 18-character Mainland China Unified Social Credit Codes."
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open 86HC Due Diligence" url={DUE_DILIGENCE_HUB_URL} icon={Icon.Globe} />
            </ActionPanel>
          }
        />
      )}

      {!usccNotice && errorMessage && (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Search Unavailable"
          description={errorMessage}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Get Free API Key" url={quotaUrl} icon={Icon.Globe} />
              <Action title="Open Extension Preferences" onAction={openExtensionPreferences} icon={Icon.Gear} />
            </ActionPanel>
          }
        />
      )}

      {!usccNotice && !errorMessage && trimmedQuery.length < 2 && (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="Search 3.94M+ Hong Kong Companies"
          description="Type at least 2 characters — English/Chinese name, 8-digit BRN/UBI, BRC string, or legacy 7-digit CR No."
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open 86HC Due Diligence" url={DUE_DILIGENCE_HUB_URL} icon={Icon.Globe} />
              <Action title="Open Extension Preferences" onAction={openExtensionPreferences} icon={Icon.Gear} />
            </ActionPanel>
          }
        />
      )}

      {!usccNotice && !errorMessage && trimmedQuery.length >= 2 && !isLoading && items.length === 0 && (
        <List.EmptyView
          icon={Icon.Building}
          title="No Matching Companies"
          description={`No Hong Kong legal entity matched "${trimmedQuery}".`}
        />
      )}

      {items.map((item, idx) => {
        const incDate = extractIsoDate(item.inc_date);
        const sanitizedCr = sanitizeStatutoryCrNo(item.cr_no, incDate);
        const dissolved = isDissolvedStatus(item.status, item.status_code);
        const title = item.name_en || item.name_zh || "Hong Kong Company";
        const subtitle = item.name_en && item.name_zh ? item.name_zh : "";
        const lookupRef = item.entity_ref || sanitizedCr || item.name_en || item.name_zh || "";
        const dossierUrl = item.company_url_en || item.company_url || DUE_DILIGENCE_HUB_URL;

        const accessories: List.Item.Accessory[] = [];
        if (sanitizedCr) {
          accessories.push({
            text: `CR ${sanitizedCr}`,
            tooltip: "Legacy 7-digit CR No. (ceased at 3352767)",
          });
        }
        if (incDate) {
          accessories.push({ text: incDate, tooltip: "Incorporation Date" });
        }
        accessories.push({
          tag: {
            value: item.status || "Unknown",
            color: dissolved ? Color.Red : Color.Green,
          },
        });

        return (
          <List.Item
            key={`${item.entity_ref || sanitizedCr || title}-${idx}`}
            icon={Icon.Building}
            title={title}
            subtitle={subtitle}
            accessories={accessories}
            actions={
              <ActionPanel>
                {lookupRef && (
                  <Action.Push
                    title="Inspect Full Profile & BRN"
                    icon={Icon.Document}
                    target={<CompanyDetailView identifier={lookupRef} mode="detail" />}
                  />
                )}
                {lookupRef && (
                  <Action.Push
                    title="Check Form NAR1 Deadline"
                    icon={Icon.Calendar}
                    target={<AnnualReturnDetailView identifier={lookupRef} />}
                  />
                )}
                <Action.OpenInBrowser title="Open on 86HC" url={dossierUrl} icon={Icon.Globe} />
                <Action.CopyToClipboard title="Copy Legal Name" content={title} icon={Icon.Clipboard} />
                {sanitizedCr && (
                  <Action.CopyToClipboard title="Copy Legacy CR No." content={sanitizedCr} icon={Icon.Tag} />
                )}
                <Action title="Open Extension Preferences" onAction={openExtensionPreferences} icon={Icon.Gear} />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
