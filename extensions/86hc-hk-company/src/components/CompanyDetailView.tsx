import { Action, ActionPanel, Color, Detail, Icon, openExtensionPreferences } from "@raycast/api";
import { useEffect, useState } from "react";
import { DUE_DILIGENCE_HUB_URL, FREE_API_KEY_URL } from "../lib/constants";
import { ApiError, getCompanyDetail, getExtensionConfig } from "../lib/api";
import {
  buildCompanyDetailMarkdown,
  buildCompanySummaryText,
  buildW8BenEMarkdown,
  buildW8BenESummaryText,
} from "../lib/formatters";
import {
  classifyW8BenEBrn,
  extractIsoDate,
  formatCrNoDisplay,
  isDissolvedStatus,
  pluralize,
  sanitizeStatutoryCrNo,
} from "../lib/normalizer";
import type { CompanyDetailProfile } from "../lib/types";
import { AnnualReturnDetailView } from "./AnnualReturnDetailView";

interface CompanyDetailViewProps {
  identifier: string;
  mode?: "detail" | "w8bene";
  initialCompany?: CompanyDetailProfile;
}

export function CompanyDetailView({ identifier, mode = "detail", initialCompany }: CompanyDetailViewProps) {
  const { language } = getExtensionConfig();
  const [company, setCompany] = useState<CompanyDetailProfile | null>(initialCompany ?? null);
  const [isLoading, setIsLoading] = useState<boolean>(!initialCompany);
  const [error, setError] = useState<ApiError | Error | null>(null);

  useEffect(() => {
    if (initialCompany) {
      return;
    }
    const controller = new AbortController();
    setIsLoading(true);
    setError(null);

    getCompanyDetail(identifier, controller.signal)
      .then((res) => {
        const match = res.companies && res.companies.length > 0 ? res.companies[0] : null;
        if (!match) {
          setError(
            new ApiError({
              code: "company_not_found",
              message: `No Hong Kong company record matched "${identifier}". Try searching by partial name first.`,
            }),
          );
          setCompany(null);
        } else {
          setCompany(match);
        }
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        setError(err instanceof Error ? err : new Error("Failed to load company profile."));
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [identifier, initialCompany]);

  if (error) {
    const isQuota = error instanceof ApiError && error.httpStatus === 402;
    const actionUrl = isQuota && error instanceof ApiError ? error.topupUrl || error.freeApiKeyUrl : FREE_API_KEY_URL;
    const markdown = [
      `# ${isQuota ? "Daily Free Quota Reached" : "Lookup Unavailable"}`,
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
        navigationTitle={mode === "w8bene" ? "W-8BEN-E BRN/UBI Check" : "Company Profile"}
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
        navigationTitle={mode === "w8bene" ? "W-8BEN-E BRN/UBI Check" : "Company Profile"}
      />
    );
  }

  const brnInfo = classifyW8BenEBrn(company);
  const incDate = extractIsoDate(company.incorporation_date);
  const sanitizedCr = sanitizeStatutoryCrNo(company.cr_no, incDate, company.brn || company.br_no);
  const crDisplay = formatCrNoDisplay(company.cr_no, incDate, company.brn || company.br_no);
  const dissolved = isDissolvedStatus(company.status, company.status_code);
  const totalDocs = company.official_filings_summary?.total_verified_documents ?? 0;
  const dossierUrl = company.company_url_en || company.company_url || DUE_DILIGENCE_HUB_URL;
  const litigationUrl = company.recommended_actions?.litigation_winding_up_search || "";
  const nar1Identifier = brnInfo.usableAsForeignTin
    ? brnInfo.value
    : sanitizedCr || company.name_en || company.name_zh_tc || identifier;

  const markdown =
    mode === "w8bene" ? buildW8BenEMarkdown(company, language) : buildCompanyDetailMarkdown(company, language);
  const summaryText =
    mode === "w8bene" ? buildW8BenESummaryText(company, language) : buildCompanySummaryText(company, language);

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      navigationTitle={company.name_en || company.name_zh_tc || "Company Profile"}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Statutory Status">
            <Detail.Metadata.TagList.Item
              text={company.status || "Unknown"}
              color={dissolved ? Color.Red : Color.Green}
            />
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
