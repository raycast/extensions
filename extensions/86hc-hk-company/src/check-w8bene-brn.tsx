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
import { useEffect, useState } from "react";
import { CompanyDetailView } from "./components/CompanyDetailView";
import { ApiError, getCompanyDetail, searchCompanies } from "./lib/api";
import { DUE_DILIGENCE_HUB_URL, FREE_API_KEY_URL } from "./lib/constants";
import { extractIsoDate, isDissolvedStatus, normalizeCompanyInput, sanitizeStatutoryCrNo } from "./lib/normalizer";
import type { CompanyDetailProfile, SearchCompanyItem } from "./lib/types";

interface W8BenEArguments {
  identifier?: string;
}

function W8BenELookupResolver({ identifier }: { identifier: string }) {
  const [resolved, setResolved] = useState<CompanyDetailProfile | null>(null);
  const [candidates, setCandidates] = useState<SearchCompanyItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [quotaUrl, setQuotaUrl] = useState<string>(FREE_API_KEY_URL);

  useEffect(() => {
    const normalized = normalizeCompanyInput(identifier);
    if (normalized.isMainlandUscc) {
      setErrorMessage(
        "This looks like an 18-character Mainland China USCC. IRS Form W-8BEN-E Foreign TIN verification here applies to Hong Kong 8-digit BRN/UBI records.",
      );
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    setErrorMessage(null);

    getCompanyDetail(normalized.query, controller.signal)
      .then(async (detailRes) => {
        if (detailRes.companies && detailRes.companies.length > 0) {
          setResolved(detailRes.companies[0]);
          return;
        }
        if (!normalized.looksLikeBrn && !normalized.looksLikeLegacyCr) {
          const searchRes = await searchCompanies(normalized.query, 8, controller.signal);
          setCandidates(searchRes.companies || []);
        } else {
          setErrorMessage(`No Hong Kong company matched "${identifier}".`);
        }
      })
      .catch((err: unknown) => {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        if (err instanceof ApiError) {
          setErrorMessage(err.message);
          setQuotaUrl(err.topupUrl || err.freeApiKeyUrl || FREE_API_KEY_URL);
        } else {
          setErrorMessage(err instanceof Error ? err.message : "Verification failed.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [identifier]);

  if (resolved) {
    return <CompanyDetailView identifier={identifier} mode="w8bene" initialCompany={resolved} />;
  }

  return (
    <List isLoading={isLoading} navigationTitle="Select Hong Kong Entity">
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
      {!errorMessage && !isLoading && candidates.length === 0 && (
        <List.EmptyView
          icon={Icon.Building}
          title="No Matching Entities"
          description={`No Hong Kong legal entity matched "${identifier}".`}
        />
      )}
      {candidates.map((item, idx) => {
        const incDate = extractIsoDate(item.inc_date);
        const sanitizedCr = sanitizeStatutoryCrNo(item.cr_no, incDate);
        const dissolved = isDissolvedStatus(item.status, item.status_code);
        const title = item.name_en || item.name_zh || "Hong Kong Company";
        const ref = item.entity_ref || sanitizedCr || item.name_en || item.name_zh || "";

        return (
          <List.Item
            key={`${ref}-${idx}`}
            icon={Icon.Building}
            title={title}
            subtitle={item.name_en && item.name_zh ? item.name_zh : ""}
            accessories={[
              ...(sanitizedCr ? [{ text: `CR ${sanitizedCr}` }] : []),
              { tag: { value: item.status || "Unknown", color: dissolved ? Color.Red : Color.Green } },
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
    </List>
  );
}

export default function CheckW8BenECommand(props: LaunchProps<{ arguments: W8BenEArguments }>) {
  const { push } = useNavigation();
  const initialArg = String(props.arguments?.identifier || "").trim();
  const [identifierError, setIdentifierError] = useState<string | undefined>();

  if (initialArg) {
    return <W8BenELookupResolver identifier={initialArg} />;
  }

  return (
    <Form
      navigationTitle="Check W-8BEN-E BRN/UBI"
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
