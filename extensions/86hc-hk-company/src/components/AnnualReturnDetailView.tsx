import { Action, ActionPanel, Color, Detail, Icon, openExtensionPreferences } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useRef } from "react";
import { ApiError, getExtensionConfig, inspectAnnualReturn } from "../lib/api";
import { ANNUAL_RETURN_HUB_URL, FREE_API_KEY_URL } from "../lib/constants";
import { buildAnnualReturnMarkdown, buildAnnualReturnSummaryText } from "../lib/formatters";
import {
  extractIsoDate,
  formatCompanyTypeDisplay,
  formatCrNoDisplay,
  formatHkd,
  isNonHkCompanyType,
  looksLikeExactIdentifier,
  matchesExactIdentifier,
  normalizeCompanyInput,
  pluralize,
} from "../lib/normalizer";
import type { DisplayLang } from "../lib/types";

interface AnnualReturnDetailViewProps {
  identifier: string;
  isRootView?: boolean;
}

export function AnnualReturnDetailView({ identifier, isRootView = false }: AnnualReturnDetailViewProps) {
  const { apiKeyCacheKey, language } = getExtensionConfig();
  const normalized = normalizeCompanyInput(identifier);
  const abortable = useRef<AbortController | undefined>(undefined);

  const { data, isLoading, error } = useCachedPromise(
    async (id: string, keyFingerprint: string, lang: DisplayLang) => {
      void keyFingerprint;
      void lang;
      const res = await inspectAnnualReturn(id, abortable.current?.signal);
      if (looksLikeExactIdentifier(id) && (!res.company || !matchesExactIdentifier(res.company, id))) {
        throw new ApiError({
          code: "company_not_found",
          message: `No matching Hong Kong entity was found for "${id}". Confirm the company name, 8-digit BRN/UBI, or legacy CR No. and try again.`,
        });
      }
      return res;
    },
    [normalized.query, apiKeyCacheKey, language],
    {
      execute: !normalized.isMainlandUscc && normalized.query.length >= 2,
      abortable,
    },
  );

  if (normalized.isMainlandUscc) {
    return (
      <Detail
        markdown={[
          "# Mainland China USCC Detected",
          "",
          "86HC Annual Return compliance checks apply to Hong Kong legal entities (Cap. 622 / Cap. 310), not 18-character Mainland China Unified Social Credit Codes.",
        ].join("\n")}
        navigationTitle={isRootView ? undefined : "Annual Return Deadline & Late Fees"}
        actions={
          <ActionPanel>
            <Action.OpenInBrowser title="Open Annual Return Guide" url={ANNUAL_RETURN_HUB_URL} icon={Icon.Globe} />
            <Action title="Open Extension Preferences" onAction={openExtensionPreferences} icon={Icon.Gear} />
          </ActionPanel>
        }
      />
    );
  }

  if (normalized.query.length < 2) {
    return (
      <Detail
        markdown={[
          "# Identifier Too Short",
          "",
          "Enter at least 2 characters (company name, 8-digit BRN/UBI, or legacy 7-digit CR No.) to check the Form NAR1 schedule.",
        ].join("\n")}
        navigationTitle={isRootView ? undefined : "Form NAR1 Deadline & Late Fees"}
        actions={
          <ActionPanel>
            <Action.OpenInBrowser title="Open Annual Return Guide" url={ANNUAL_RETURN_HUB_URL} icon={Icon.Globe} />
            <Action title="Open Extension Preferences" onAction={openExtensionPreferences} icon={Icon.Gear} />
          </ActionPanel>
        }
      />
    );
  }

  if (error) {
    const isQuota = error instanceof ApiError && error.httpStatus === 402;
    const isNotFound = error instanceof ApiError && error.code === "company_not_found";
    const targetUrl = isQuota && error instanceof ApiError ? error.freeApiKeyUrl : ANNUAL_RETURN_HUB_URL;
    const heading = isQuota
      ? "Rate or Quota Limit Reached"
      : isNotFound
        ? "No Matching Entity"
        : "Form NAR1 Check Unavailable";
    return (
      <Detail
        markdown={[`# ${heading}`, "", error.message].join("\n")}
        navigationTitle={isRootView ? undefined : "Form NAR1 Deadline & Late Fees"}
        actions={
          <ActionPanel>
            <Action.OpenInBrowser
              title={isQuota ? "Get Free API Key" : "Open Annual Return Guide"}
              url={targetUrl || FREE_API_KEY_URL}
              icon={Icon.Globe}
            />
            <Action title="Open Extension Preferences" onAction={openExtensionPreferences} icon={Icon.Gear} />
          </ActionPanel>
        }
      />
    );
  }

  if (!data) {
    return (
      <Detail
        isLoading={isLoading}
        markdown={`Checking Form NAR1 schedule for \`${identifier}\` on 86hc.com…`}
        navigationTitle={isRootView ? undefined : "Form NAR1 Deadline & Late Fees"}
      />
    );
  }

  const comp = data.company || {};
  const sched = data.compliance_schedule || {};
  const fees = data.gov_fees || {};
  const incDate = extractIsoDate(comp.incorp_date);
  const crDisplay = formatCrNoDisplay(comp.cr_no, incDate, comp.br_no);
  const companyTypeDisplay = formatCompanyTypeDisplay(comp.company_type);
  const annualReturnForm = isNonHkCompanyType(comp.company_type, comp.cr_no) ? "Form NN3" : "Form NAR1";
  const brnDisplay = comp.br_no
    ? comp.brn_masked || comp.br_no.includes("*")
      ? `${comp.br_no} (Masked)`
      : comp.br_no
    : "Not recorded";
  const overdueDays = sched.overdue_days ?? 0;

  const tierLabel = String(sched.tier_label || "").trim();
  let cycleTagText = tierLabel || "Unknown";
  let cycleTagColor: Color = tierLabel ? Color.Blue : Color.SecondaryText;
  if (comp.is_dissolved) {
    cycleTagText = "Dissolved (N/A)";
    cycleTagColor = Color.Red;
  } else if (sched.is_current_cycle_filed) {
    cycleTagText = "Current Cycle Filed";
    cycleTagColor = Color.Green;
  } else if (overdueDays > 0) {
    cycleTagText = `Overdue (${pluralize(overdueDays, "day", "days")})`;
    cycleTagColor = Color.Orange;
  }

  return (
    <Detail
      isLoading={isLoading}
      markdown={buildAnnualReturnMarkdown(data)}
      navigationTitle={isRootView ? undefined : comp.name_en || comp.name_zh || `${annualReturnForm} Deadline`}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Filing Status">
            <Detail.Metadata.TagList.Item text={cycleTagText} color={cycleTagColor} />
          </Detail.Metadata.TagList>
          {companyTypeDisplay && <Detail.Metadata.Label title="Entity Type" text={companyTypeDisplay} />}
          <Detail.Metadata.Label title="8-Digit BRN / UBI" text={brnDisplay} />
          <Detail.Metadata.Label title="Legacy CR No." text={crDisplay} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Anniversary Date" text={sched.anniversary_date || "—"} />
          <Detail.Metadata.Label title={`42-Day ${annualReturnForm} Deadline`} text={sched.cr_deadline || "—"} />
          {sched.brc_deadline && <Detail.Metadata.Label title="BRC Renewal Date" text={sched.brc_deadline} />}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title={`CR ${annualReturnForm} Fee`} text={formatHkd(fees.cr_gov_fee)} />
          <Detail.Metadata.Label title="IRD BRC Fee & Levy" text={formatHkd(fees.brc_gov_fee)} />
          <Detail.Metadata.Label title="Total Gov. Fees" text={formatHkd(fees.gov_fee_total)} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label
            title="Archive Status"
            text={sched.has_synced_archive ? "Synced ICRIS Index" : "Pending Sync"}
          />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.CopyToClipboard
            title="Copy Compliance Summary"
            content={buildAnnualReturnSummaryText(data)}
            icon={Icon.Clipboard}
          />
          {data.apply_url && (
            <Action.OpenInBrowser title="Open Filing Page" url={data.apply_url} icon={Icon.Calendar} />
          )}
          {comp.company_url && (
            <Action.OpenInBrowser title="Open Dossier on 86HC" url={comp.company_url} icon={Icon.Globe} />
          )}
          <Action.OpenInBrowser
            title="Open Statutory Guide"
            url={data.hub_url || ANNUAL_RETURN_HUB_URL}
            icon={Icon.Document}
          />
          <Action title="Open Extension Preferences" onAction={openExtensionPreferences} icon={Icon.Gear} />
        </ActionPanel>
      }
    />
  );
}
