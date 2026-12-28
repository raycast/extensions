import { Action, ActionPanel, Color, Detail, Icon, openExtensionPreferences } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useRef } from "react";
import { ApiError, getCompanyDetail, getExtensionConfig } from "../lib/api";
import { DUE_DILIGENCE_HUB_URL, FREE_API_KEY_URL } from "../lib/constants";
import {
  buildCompanyDetailMarkdown,
  buildCompanySummaryText,
  buildW8BenEMarkdown,
  buildW8BenESummaryText,
} from "../lib/formatters";
import {
  classifyW8BenEBrn,
  extractIsoDate,
  findMatchingCompany,
  formatCrNoDisplay,
  isDissolvedStatus,
  pluralize,
  sanitizeStatutoryCrNo,
} from "../lib/normalizer";
import type { CompanyDetailProfile, DisplayLang } from "../lib/types";
import { AnnualReturnDetailView } from "./AnnualReturnDetailView";

interface CompanyDetailViewProps {
  identifier: string;
  mode?: "detail" | "w8bene";
  initialCompany?: CompanyDetailProfile;
  isRootView?: boolean;
}

export function CompanyDetailView({
  identifier,
  mode = "detail",
  initialCompany,
  isRootView = false,
}: CompanyDetailViewProps) {
  const { apiKeyCacheKey, language } = getExtensionConfig();
  const abortable = useRef<AbortController | undefined>(undefined);

  const { data, isLoading, error } = useCachedPromise(
    async (id: string, keyFingerprint: string, lang: DisplayLang) => {
      void keyFingerprint;
      void lang;
      const res = await getCompanyDetail(id, abortable.current?.signal);
      const match = findMatchingCompany(res.companies, id);
      if (!match) {
        throw new ApiError({
          code: "company_not_found",
          message: `No matching Hong Kong entity was found for "${id}". Try searching by partial name first.`,
        });
      }
      return match;
    },
    [identifier, apiKeyCacheKey, language],
    {
      execute: !initialCompany,
      abortable,
    },
  );

  const company = initialCompany ?? data ?? null;

  if (!initialCompany && error) {
    const isQuota = error instanceof ApiError && error.httpStatus === 402;
    const isNotFound = error instanceof ApiError && error.code === "company_not_found";
    const actionUrl = isQuota && error instanceof ApiError ? error.topupUrl || error.freeApiKeyUrl : FREE_API_KEY_URL;
    const heading = isQuota ? "Daily Free Quota Reached" : isNotFound ? "No Matching Entity" : "Lookup Unavailable";
    const markdown = [
      `# ${heading}`,
      "",
      error.message,
      "",
      isQuota
        ? "Sign in free on 86hc.com to create a personal API key (20 free company profiles and 50 searches per day), then paste it into Extension Preferences."
        : "Confirm the Hong Kong company name, 8-digit BRN/UBI, or legacy 7-digit CR No. and try again.",
    ].join("\n");

    return (
      <Detail
        markdown={markdown}
        navigationTitle={isRootView ? undefined : mode === "w8bene" ? "W-8BEN-E BRN/UBI Check" : "Company Profile"}
        actions={
          <ActionPanel>
            <Action.OpenInBrowser
              title={isQuota ? "Get Free API Key" : "Open 86HC Due Diligence"}
              url={isQuota ? actionUrl : DUE_DILIGENCE_HUB_URL}
              icon={Icon.Globe}
            />
            <Action title="Open Extension Preferences" onAction={openExtensionPreferences} icon={Icon.Gear} />
          </ActionPanel>
        }
      />
    );
  }

  if (!company) {
    return (
      <Detail
        isLoading={isLoading}
        markdown={`Looking up \`${identifier}\` on 86hc.com…`}
        navigationTitle={isRootView ? undefined : mode === "w8bene" ? "W-8BEN-E BRN/UBI Check" : "Company Profile"}
      />
    );
  }

  const brnInfo = classifyW8BenEBrn(company);
  const incDate = extractIsoDate(company.incorporation_date);
  const sanitizedCr = sanitizeStatutoryCrNo(company.cr_no, incDate, company.brn || company.br_no);
  const crDisplay = formatCrNoDisplay(company.cr_no, incDate, company.brn || company.br_no);
  const dissolved = isDissolvedStatus(company.status, company.status_code);
  const statusText = String(company.status || "").trim() || "Unknown";
  const statusColor = dissolved ? Color.Red : statusText === "Unknown" ? Color.SecondaryText : Color.Green;
  const totalDocs = company.official_filings_summary?.total_verified_documents ?? 0;
  const dossierUrl = company.company_url_en || company.company_url || DUE_DILIGENCE_HUB_URL;
  const litigationUrl = company.recommended_actions?.litigation_winding_up_search || "";
  const nar1Identifier = brnInfo.usableAsForeignTin
    ? brnInfo.value
    : company.entity_ref || sanitizedCr || company.name_en || company.name_zh_tc || identifier;

  const markdown =
    mode === "w8bene" ? buildW8BenEMarkdown(company, language) : buildCompanyDetailMarkdown(company, language);
  const summaryText =
    mode === "w8bene" ? buildW8BenESummaryText(company, language) : buildCompanySummaryText(company, language);

  return (
    <Detail
      isLoading={!initialCompany && isLoading}
      markdown={markdown}
      navigationTitle={isRootView ? undefined : company.name_en || company.name_zh_tc || "Company Profile"}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Statutory Status">
            <Detail.Metadata.TagList.Item text={statusText} color={statusColor} />
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label
            title="8-Digit BRN / UBI"
            text={brnInfo.usableAsForeignTin ? brnInfo.value : brnInfo.label}
            icon={brnInfo.usableAsForeignTin ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Warning}
          />
          <Detail.Metadata.Label title="Legacy CR No." text={crDisplay} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Incorporation Date" text={incDate || "—"} />
          <Detail.Metadata.Label title="Annual Return (MM-DD)" text={company.annual_return_mm_dd || "—"} />
          {company.company_type_en && <Detail.Metadata.Label title="Entity Type" text={company.company_type_en} />}
          <Detail.Metadata.Label
            title="Synced ICRIS Filings"
            text={totalDocs > 0 ? pluralize(totalDocs, "record", "records") : "Pending sync"}
          />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Link title="86hc.com Dossier" target={dossierUrl} text="Open Official Profile" />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          {brnInfo.usableAsForeignTin && (
            <Action.CopyToClipboard title="Copy 8-Digit BRN/UBI" content={brnInfo.value} icon={Icon.Clipboard} />
          )}
          <Action.CopyToClipboard
            title={mode === "w8bene" ? "Copy W-8BEN-E Summary" : "Copy Company Summary"}
            content={summaryText}
            icon={Icon.Document}
          />
          <Action.Push
            title="Check Form NAR1 Deadline"
            icon={Icon.Calendar}
            target={<AnnualReturnDetailView identifier={nar1Identifier} />}
          />
          <Action.OpenInBrowser title="Open Dossier on 86HC" url={dossierUrl} icon={Icon.Globe} />
          {litigationUrl && (
            <Action.OpenInBrowser title="Open Litigation Search" url={litigationUrl} icon={Icon.MagnifyingGlass} />
          )}
          {sanitizedCr && <Action.CopyToClipboard title="Copy Legacy CR No." content={sanitizedCr} icon={Icon.Tag} />}
          <Action title="Open Extension Preferences" onAction={openExtensionPreferences} icon={Icon.Gear} />
        </ActionPanel>
      }
    />
  );
}
