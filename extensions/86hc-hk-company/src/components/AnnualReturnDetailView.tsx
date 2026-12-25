import { Action, ActionPanel, Color, Detail, Icon, openExtensionPreferences } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useRef } from "react";
import { ApiError, inspectAnnualReturn } from "../lib/api";
import { ANNUAL_RETURN_HUB_URL, FREE_API_KEY_URL } from "../lib/constants";
import { buildAnnualReturnMarkdown, buildAnnualReturnSummaryText } from "../lib/formatters";
import { extractIsoDate, formatCrNoDisplay, formatHkd, pluralize } from "../lib/normalizer";

interface AnnualReturnDetailViewProps {
  identifier: string;
  isRootView?: boolean;
}

export function AnnualReturnDetailView({ identifier, isRootView = false }: AnnualReturnDetailViewProps) {
  const abortable = useRef<AbortController | undefined>(undefined);

  const { data, isLoading, error } = useCachedPromise(
    async (id: string) => inspectAnnualReturn(id, abortable.current?.signal),
    [identifier],
    { abortable },
  );

  if (error) {
    const isQuota = error instanceof ApiError && error.httpStatus === 402;
    const targetUrl = isQuota && error instanceof ApiError ? error.freeApiKeyUrl : ANNUAL_RETURN_HUB_URL;
    return (
      <Detail
        markdown={[
          `# ${isQuota ? "Rate or Quota Limit Reached" : "Form NAR1 Check Unavailable"}`,
          "",
          error.message,
        ].join("\n")}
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
  const overdueDays = sched.overdue_days ?? 0;

  let cycleTagText = sched.tier_label || "Check ICRIS";
  let cycleTagColor: Color = Color.Blue;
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
      navigationTitle={isRootView ? undefined : comp.name_en || comp.name_zh || "Form NAR1 Deadline"}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Filing Status">
            <Detail.Metadata.TagList.Item text={cycleTagText} color={cycleTagColor} />
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label title="8-Digit BRN / UBI" text={comp.br_no || "Not recorded"} />
          <Detail.Metadata.Label title="Legacy CR No." text={crDisplay} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Anniversary Date" text={sched.anniversary_date || "—"} />
          <Detail.Metadata.Label title="42-Day NAR1 Deadline" text={sched.cr_deadline || "—"} />
          {sched.brc_deadline && <Detail.Metadata.Label title="BRC Renewal Date" text={sched.brc_deadline} />}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="CR Form NAR1 Fee" text={formatHkd(fees.cr_gov_fee)} />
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
