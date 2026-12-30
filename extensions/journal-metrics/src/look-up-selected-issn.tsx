import { useCallback, useEffect, useRef } from "react";
import { Action, getSelectedText, Icon, LaunchType, List, launchCommand, useNavigation } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { JournalDetails } from "./components/journal-details.tsx";
import { JournalPreviewActions } from "./components/journal-preview-actions.tsx";
import { JournalPreviewDetail } from "./components/journal-preview-detail.tsx";
import { ErrorEmptyView, StateEmptyView, type EmptyStateAction } from "./components/state-empty-view.tsx";
import { extractIssn } from "./lib/issn.ts";
import { isAbortError, toOpenAlexError, type JournalSource, type OpenAlexError } from "./lib/openalex.ts";
import {
  buildSearchRowSubtitle,
  describeApiKeyProblem,
  describeInvalidIssn,
  describeOpenAlexError,
} from "./lib/presentation.ts";
import { getApiKeyResolution, getJournalByIssn } from "./lib/service.ts";

type LookupOutcome =
  | { status: "no-selection" }
  | { status: "no-issn" }
  | { status: "invalid-issn"; raw: string }
  | { status: "error"; issn: string; error: OpenAlexError }
  | { status: "success"; journal: JournalSource };

export default function LookUpSelectedIssnCommand() {
  const apiKeyResolution = getApiKeyResolution();
  const apiKey = apiKeyResolution.ok ? apiKeyResolution.apiKey : "";
  const abortable = useRef<AbortController>(null);
  const navigation = useNavigation();
  const autoPushedOutcome = useRef<LookupOutcome | null>(null);

  const {
    data: outcome,
    isLoading: isFetching,
    revalidate,
  } = usePromise(
    async (key: string): Promise<LookupOutcome> => {
      let selectedText: string;
      try {
        selectedText = await getSelectedText();
      } catch {
        return { status: "no-selection" };
      }

      if (selectedText.trim().length === 0) return { status: "no-selection" };

      const candidate = extractIssn(selectedText);
      if (candidate.kind === "none") return { status: "no-issn" };
      if (candidate.kind === "invalid") return { status: "invalid-issn", raw: candidate.raw };

      try {
        const journal = await getJournalByIssn(candidate.issn, { apiKey: key, signal: abortable.current?.signal });
        return { status: "success", journal };
      } catch (error) {
        if (isAbortError(error)) throw error;
        return { status: "error", issn: candidate.issn, error: toOpenAlexError(error) };
      }
    },
    [apiKey],
    { execute: apiKey.length > 0, abortable },
  );

  const retry = useCallback(async () => {
    await revalidate();
  }, [revalidate]);

  const rereadSelectedText = useCallback(async () => {
    navigation.pop();
    await revalidate();
  }, [navigation, revalidate]);

  const openSearchJournals = useCallback(async () => {
    try {
      await launchCommand({ name: "search-journals", type: LaunchType.UserInitiated });
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Open Search Journals" });
    }
  }, []);

  // Open the full details screen on the navigation stack so Escape returns to the single journal row.
  useEffect(() => {
    if (outcome?.status !== "success" || autoPushedOutcome.current === outcome) return;
    autoPushedOutcome.current = outcome;
    navigation.push(
      <JournalDetails
        journal={outcome.journal}
        apiKey={apiKey}
        extraActions={
          <>
            <Action title="Read Selected Text Again" icon={Icon.TextSelection} onAction={rereadSelectedText} />
            <Action title="Search Journals" icon={Icon.MagnifyingGlass} onAction={openSearchJournals} />
          </>
        }
      />,
    );
  }, [outcome, apiKey, navigation, rereadSelectedText, openSearchJournals]);

  if (!apiKeyResolution.ok) {
    return (
      <List filtering={false} searchBarPlaceholder="ISSN from selected text">
        <ErrorEmptyView presentation={describeApiKeyProblem(apiKeyResolution.problem)} />
      </List>
    );
  }

  const retryAction: EmptyStateAction = { title: "Try Again", icon: Icon.ArrowClockwise, onAction: retry };
  const searchAction: EmptyStateAction = {
    title: "Search Journals",
    icon: Icon.MagnifyingGlass,
    onAction: openSearchJournals,
  };

  const renderContent = () => {
    if (!outcome) {
      return (
        <StateEmptyView
          icon="search"
          title="Reading Selected Text…"
          description="Looking for an ISSN in the selected text."
        />
      );
    }

    switch (outcome.status) {
      case "no-selection":
        return (
          <StateEmptyView
            icon="info"
            title="No Selected Text"
            description="Select an ISSN or text that contains one in another app, then run this command again."
            primaryAction={retryAction}
            secondaryActions={[searchAction]}
          />
        );
      case "no-issn":
        return (
          <StateEmptyView
            icon="search"
            title="No ISSN Found"
            description="The selected text doesn't contain an ISSN. Select text with an ISSN, such as 1678-4464 or 0102-311X, and try again."
            primaryAction={retryAction}
            secondaryActions={[searchAction]}
          />
        );
      case "invalid-issn":
        return (
          <ErrorEmptyView
            presentation={{
              ...describeInvalidIssn(outcome.raw),
              icon: "warning",
              showRetry: true,
              showPreferences: false,
              showSearchJournals: true,
            }}
            onRetry={retry}
            onSearchJournals={openSearchJournals}
          />
        );
      case "error":
        return (
          <ErrorEmptyView
            presentation={describeOpenAlexError(outcome.error, { issn: outcome.issn })}
            onRetry={retry}
            onSearchJournals={openSearchJournals}
          />
        );
      case "success":
        return (
          <List.Item
            id={outcome.journal.id}
            title={outcome.journal.displayName}
            subtitle={buildSearchRowSubtitle(outcome.journal)}
            icon={Icon.Book}
            detail={<JournalPreviewDetail source={outcome.journal} />}
            actions={
              <JournalPreviewActions
                journal={outcome.journal}
                apiKey={apiKey}
                onReadAgain={retry}
                onSearchJournals={openSearchJournals}
              />
            }
          />
        );
    }
  };

  return (
    <List
      isLoading={apiKey.length > 0 && isFetching}
      filtering={false}
      isShowingDetail={outcome?.status === "success"}
      searchBarPlaceholder="ISSN from selected text"
    >
      {renderContent()}
    </List>
  );
}
