import { Action, ActionPanel, Color, Icon, List, openExtensionPreferences } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { AnnualReturnDetailView } from "./components/AnnualReturnDetailView";
import { CompanyDetailView } from "./components/CompanyDetailView";
import { ApiError, getExtensionConfig, searchCompanies } from "./lib/api";
import { DUE_DILIGENCE_HUB_URL, FREE_API_KEY_URL } from "./lib/constants";
import {
  extractIsoDate,
  isDissolvedStatus,
  normalizeCompanyInput,
  pickOfficialChineseName,
  sanitizeStatutoryCrNo,
} from "./lib/normalizer";
import type { DisplayLang } from "./lib/types";

export default function SearchHkCompanyCommand() {
  const { apiKeyCacheKey, language } = getExtensionConfig();
  const [searchText, setSearchText] = useState("");
  const abortable = useRef<AbortController | undefined>(undefined);
  const normalized = normalizeCompanyInput(searchText);
  const usccNotice = normalized.query.length >= 2 && normalized.isMainlandUscc;
  const shouldFetch = normalized.query.length >= 2 && !normalized.isMainlandUscc;

  const { data, isLoading, error } = useCachedPromise(
    async (query: string, keyFingerprint: string, lang: DisplayLang) => {
      void keyFingerprint;
      void lang;
      const res = await searchCompanies(query, 10, abortable.current?.signal);
      return { query, companies: res.companies || [] };
    },
    [normalized.query, apiKeyCacheKey, language],
    {
      execute: shouldFetch,
      abortable,
    },
  );

  const trimmedQuery = searchText.trim();
  const hasCurrentData = data?.query === normalized.query;
  const errorMessage = shouldFetch && !isLoading && error ? error.message || "Search failed." : null;
  const isQueryPending = shouldFetch && (isLoading || (!errorMessage && !hasCurrentData));
  const items = shouldFetch && !errorMessage && hasCurrentData ? data.companies : [];
  const quotaUrl =
    error instanceof ApiError ? error.topupUrl || error.freeApiKeyUrl || FREE_API_KEY_URL : FREE_API_KEY_URL;

  return (
    <List
      isLoading={isQueryPending}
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

      {!usccNotice && shouldFetch && errorMessage && (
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

      {!usccNotice && shouldFetch && !errorMessage && !isQueryPending && items.length === 0 && (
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
        const statusText = String(item.status || "").trim() || "Unknown";
        const statusColor = dissolved ? Color.Red : statusText === "Unknown" ? Color.SecondaryText : Color.Green;
        const nameEn = String(item.name_en || "").trim();
        const nameZh = pickOfficialChineseName(item, language);
        const title = nameEn || nameZh || "Hong Kong Company";
        const subtitle = nameEn && nameZh ? nameZh : "";
        const lookupRef = item.entity_ref || sanitizedCr || nameEn || nameZh || "";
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
            value: statusText,
            color: statusColor,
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
