import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  List,
  openExtensionPreferences,
  useNavigation,
  type LaunchProps,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { CompanyDetailView } from "./components/CompanyDetailView";
import { ApiError, getCompanyDetail, getExtensionConfig, searchCompanies } from "./lib/api";
import { DUE_DILIGENCE_HUB_URL, FREE_API_KEY_URL } from "./lib/constants";
import {
  extractIsoDate,
  findMatchingCompany,
  findUniqueExactNameCandidate,
  isDissolvedStatus,
  looksLikeExactIdentifier,
  matchesCompanyName,
  normalizeCompanyInput,
  pickOfficialChineseName,
  pluralize,
  sanitizeStatutoryCrNo,
} from "./lib/normalizer";
import type { CompanyDetailProfile, DisplayLang, SearchCompanyItem } from "./lib/types";

const NAME_RESOLUTION_SEARCH_LIMIT = 8;

interface ResolverResult {
  resolved: CompanyDetailProfile | null;
  candidates: SearchCompanyItem[];
  totalMatched: number;
  notFoundMessage: string | null;
}

function W8BenELookupResolver({ identifier, isRootView = false }: { identifier: string; isRootView?: boolean }) {
  const { apiKeyCacheKey, language } = getExtensionConfig();
  const normalized = normalizeCompanyInput(identifier);
  const isExactId = looksLikeExactIdentifier(normalized.query);
  const abortable = useRef<AbortController | undefined>(undefined);

  const { data, isLoading, error } = useCachedPromise(
    async (
      rawQuery: string,
      looksLikeExactId: boolean,
      keyFingerprint: string,
      lang: DisplayLang,
    ): Promise<ResolverResult> => {
      void keyFingerprint;
      void lang;
      if (looksLikeExactId) {
        const detailRes = await getCompanyDetail(rawQuery, abortable.current?.signal);
        const matched = findMatchingCompany(detailRes.companies, rawQuery);
        if (matched) {
          return { resolved: matched, candidates: [], totalMatched: 0, notFoundMessage: null };
        }
        return {
          resolved: null,
          candidates: [],
          totalMatched: 0,
          notFoundMessage: `No matching Hong Kong entity was found for "${rawQuery}".`,
        };
      }

      const searchRes = await searchCompanies(rawQuery, NAME_RESOLUTION_SEARCH_LIMIT, abortable.current?.signal);
      const candidates = searchRes.companies || [];
      const totalMatched =
        typeof searchRes.total_matched === "number" && Number.isFinite(searchRes.total_matched)
          ? searchRes.total_matched
          : candidates.length;
      const uniqueCandidate = findUniqueExactNameCandidate(
        candidates,
        rawQuery,
        searchRes.total_matched,
        NAME_RESOLUTION_SEARCH_LIMIT,
      );
      if (uniqueCandidate) {
        const exactRef = uniqueCandidate.entity_ref || rawQuery;
        const detailRes = await getCompanyDetail(exactRef, abortable.current?.signal);
        const matched = findMatchingCompany(detailRes.companies, exactRef);
        if (matched && matchesCompanyName(matched, rawQuery)) {
          return { resolved: matched, candidates: [], totalMatched: 0, notFoundMessage: null };
        }
      }

      return {
        resolved: null,
        candidates,
        totalMatched,
        notFoundMessage: candidates.length === 0 ? `No matching Hong Kong entity was found for "${rawQuery}".` : null,
      };
    },
    [normalized.query, isExactId, apiKeyCacheKey, language],
    {
      execute: !normalized.isMainlandUscc && normalized.query.length >= 2,
      abortable,
    },
  );

  if (!error && !normalized.isMainlandUscc && data?.resolved) {
    return (
      <CompanyDetailView
        identifier={data.resolved.entity_ref || identifier}
        mode="w8bene"
        initialCompany={data.resolved}
        isRootView={isRootView}
      />
    );
  }

  let errorMessage: string | null = null;
  let quotaUrl = FREE_API_KEY_URL;
  if (normalized.isMainlandUscc) {
    errorMessage =
      "This looks like an 18-character Mainland China USCC. IRS Form W-8BEN-E Foreign TIN verification here applies to Hong Kong 8-digit BRN/UBI records.";
  } else if (normalized.query.length < 2) {
    errorMessage = "Enter at least 2 characters (company name, 8-digit BRN/UBI, or legacy 7-digit CR No.) to verify.";
  } else if (error) {
    if (error instanceof ApiError) {
      errorMessage = error.message;
      quotaUrl = error.topupUrl || error.freeApiKeyUrl || FREE_API_KEY_URL;
    } else {
      errorMessage = error.message || "Verification failed.";
    }
  }

  const notFoundMessage = !errorMessage ? data?.notFoundMessage || null : null;
  const candidates = !errorMessage && !notFoundMessage && data?.candidates ? data.candidates : [];
  const totalMatched = !errorMessage && !notFoundMessage && data ? data.totalMatched : 0;

  return (
    <List isLoading={isLoading} navigationTitle={isRootView ? undefined : "Select Hong Kong Entity"}>
      {errorMessage && (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Verification Unavailable"
          description={errorMessage}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Get Free API Key" url={quotaUrl} icon={Icon.Globe} />
              <Action title="Open Extension Preferences" onAction={openExtensionPreferences} icon={Icon.Gear} />
            </ActionPanel>
          }
        />
      )}
      {!errorMessage && !isLoading && (notFoundMessage || candidates.length === 0) && (
        <List.EmptyView
          icon={Icon.Building}
          title="No Matching Entity"
          description={notFoundMessage || `No Hong Kong legal entity matched "${identifier}".`}
        />
      )}
      {candidates.length > 0 && (
        <List.Section
          title="Matching Entities"
          subtitle={
            totalMatched > candidates.length
              ? `Showing ${candidates.length} of ${totalMatched} matches`
              : pluralize(candidates.length, "match", "matches")
          }
        >
          {candidates.map((item, idx) => {
            const incDate = extractIsoDate(item.inc_date);
            const sanitizedCr = sanitizeStatutoryCrNo(item.cr_no, incDate);
            const dissolved = isDissolvedStatus(item.status, item.status_code);
            const statusText = String(item.status || "").trim() || "Unknown";
            const statusColor = dissolved ? Color.Red : statusText === "Unknown" ? Color.SecondaryText : Color.Green;
            const nameEn = String(item.name_en || "").trim();
            const nameZh = pickOfficialChineseName(item, language);
            const title = nameEn || nameZh || "Hong Kong Company";
            const subtitle = nameEn && nameZh ? nameZh : "";
            const ref = item.entity_ref || sanitizedCr || nameEn || nameZh || "";

            return (
              <List.Item
                key={`${ref}-${idx}`}
                icon={Icon.Building}
                title={title}
                subtitle={subtitle}
                accessories={[
                  ...(sanitizedCr ? [{ text: `CR ${sanitizedCr}` }] : []),
                  { tag: { value: statusText, color: statusColor } },
                ]}
                actions={
                  <ActionPanel>
                    {ref && (
                      <Action.Push
                        title="Verify W-8BEN-E BRN/UBI"
                        icon={Icon.CheckCircle}
                        target={<CompanyDetailView identifier={ref} mode="w8bene" />}
                      />
                    )}
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}

export default function CheckW8BenECommand(props: LaunchProps<{ arguments: Arguments.CheckW8BeneBrn }>) {
  const { push } = useNavigation();
  const initialArg = String(props.arguments?.identifier || "").trim();
  const hasTooShortArg = initialArg.length > 0 && initialArg.length < 2;
  const [identifierError, setIdentifierError] = useState<string | undefined>(
    hasTooShortArg ? "Enter at least 2 characters (name, 8-digit BRN, or CR No.)." : undefined,
  );

  if (initialArg.length >= 2) {
    return <W8BenELookupResolver identifier={initialArg} isRootView />;
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Verify Foreign TIN"
            icon={Icon.CheckCircle}
            onSubmit={(values: { identifier: string }) => {
              const cleaned = String(values.identifier || "").trim();
              if (cleaned.length < 2) {
                setIdentifierError("Enter at least 2 characters (name, 8-digit BRN, or CR No.).");
                return;
              }
              setIdentifierError(undefined);
              push(<W8BenELookupResolver identifier={cleaned} />);
            }}
          />
          <Action.OpenInBrowser title="Open 86HC KYB Guide" url={DUE_DILIGENCE_HUB_URL} icon={Icon.Globe} />
          <Action title="Open Extension Preferences" onAction={openExtensionPreferences} icon={Icon.Gear} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="identifier"
        title="Company or Identifier"
        defaultValue={initialArg}
        placeholder="e.g. HC BUSINESS LIMITED, 66820292, or 2442486"
        error={identifierError}
        onChange={() => setIdentifierError(undefined)}
      />
      <Form.Description
        title="Foreign TIN Rule"
        text="Enter the 8-digit BRN/UBI in IRS Form W-8BEN-E Part I, Line 9b — never the legacy 7-digit CR No. (ceased at 3352767 on 2023-12-26). BRC branch suffixes such as -000-10-26-2 are stripped automatically."
      />
    </Form>
  );
}
