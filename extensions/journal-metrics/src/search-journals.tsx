import { useCallback, useEffect, useRef, useState } from "react";
import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { copyJournalJson } from "./components/journal-actions.tsx";
import { JournalDetails } from "./components/journal-details.tsx";
import { JournalPreviewDetail } from "./components/journal-preview-detail.tsx";
import { ErrorEmptyView, StateEmptyView } from "./components/state-empty-view.tsx";
import { clearSearchCacheEntry } from "./lib/cache.ts";
import { toHttpUrl } from "./lib/format.ts";
import { parseIssnQuery } from "./lib/issn.ts";
import { toOpenAlexError, type JournalSource } from "./lib/openalex.ts";
import {
  buildSearchRowSubtitle,
  describeApiKeyProblem,
  describeInvalidIssn,
  describeOpenAlexError,
} from "./lib/presentation.ts";
import { getApiKeyResolution, getJournalByIssn, searchJournals } from "./lib/service.ts";

const DEBOUNCE_MS = 300;
const MIN_QUERY_LENGTH = 2;

type QueryKind = "idle" | "too-short" | "invalid-issn" | "search";

type NetworkOutcome =
  { status: "results"; query: string; results: JournalSource[] } | { status: "empty"; query: string };

function classifyQuery(query: string): QueryKind {
  if (query.length === 0) return "idle";
  const candidate = parseIssnQuery(query);
  if (candidate.kind === "invalid") return "invalid-issn";
  if (candidate.kind === "none" && query.length < MIN_QUERY_LENGTH) return "too-short";
  return "search";
}

export default function SearchJournalsCommand() {
  const apiKeyResolution = getApiKeyResolution();
  const apiKey = apiKeyResolution.ok ? apiKeyResolution.apiKey : null;

  const [searchText, setSearchText] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const abortable = useRef<AbortController>(null);

  const trimmedQuery = searchText.trim();
  const queryKind = classifyQuery(trimmedQuery);
  const issnCandidate = parseIssnQuery(trimmedQuery);
  const isIssnLookup = issnCandidate.kind === "valid";
  const canSearch = Boolean(apiKey) && queryKind === "search";
  const pendingDebounce = canSearch && debouncedQuery !== trimmedQuery;
  const shouldExecute = canSearch && !pendingDebounce;

  useEffect(() => {
    if (!canSearch) {
      setDebouncedQuery("");
      return;
    }
    const timer = setTimeout(() => setDebouncedQuery(trimmedQuery), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [trimmedQuery, canSearch]);

  const {
    data,
    error,
    isLoading: isFetching,
    revalidate,
  } = usePromise(
    async (query: string, key: string): Promise<NetworkOutcome> => {
      const candidate = parseIssnQuery(query);
      if (candidate.kind === "valid") {
        const journal = await getJournalByIssn(candidate.issn, { apiKey: key, signal: abortable.current?.signal });
        return { status: "results", query, results: [journal] };
      }
      const result = await searchJournals(query, { apiKey: key, signal: abortable.current?.signal });
      return result.results.length > 0
        ? { status: "results", query, results: result.results }
        : { status: "empty", query };
    },
    [debouncedQuery, apiKey ?? ""],
    {
      execute: shouldExecute,
      abortable,
      // Errors are shown in the view's EmptyView with Retry and Preferences actions.
      onError: () => undefined,
    },
  );

  const retrySearch = useCallback(async () => {
    if (!shouldExecute) return;
    if (!isIssnLookup) await clearSearchCacheEntry(debouncedQuery);
    await revalidate();
  }, [shouldExecute, isIssnLookup, debouncedQuery, revalidate]);

  const searching = shouldExecute && isFetching;
  const showDetail = queryKind === "search" && data?.status === "results" && !searching && error === undefined;

  const renderContent = () => {
    if (!apiKeyResolution.ok) {
      return <ErrorEmptyView presentation={describeApiKeyProblem(apiKeyResolution.problem)} />;
    }

    switch (queryKind) {
      case "idle":
        return (
          <StateEmptyView
            icon="search"
            title="Search OpenAlex Journals"
            description="Type a journal name or an ISSN to view metrics, indexing, topics, and publication history."
          />
        );
      case "too-short":
        return (
          <StateEmptyView
            icon="search"
            title="Keep Typing"
            description="Enter at least 2 characters to search, or type a full ISSN such as 0102-311X."
          />
        );
      case "invalid-issn":
        return (
          <ErrorEmptyView
            presentation={{
              ...describeInvalidIssn(issnCandidate.kind === "invalid" ? issnCandidate.raw : trimmedQuery),
              icon: "warning",
              showRetry: false,
              showPreferences: false,
            }}
          />
        );
      case "search":
        break;
    }

    if (searching) {
      return (
        <StateEmptyView
          icon="search"
          title="Searching OpenAlex…"
          description={`Looking up journals for “${trimmedQuery}”.`}
        />
      );
    }

    if (error) {
      return (
        <ErrorEmptyView
          presentation={describeOpenAlexError(toOpenAlexError(error), {
            issn: issnCandidate.kind === "valid" ? issnCandidate.issn : null,
          })}
          onRetry={retrySearch}
        />
      );
    }

    if (data?.status === "empty") {
      return (
        <ErrorEmptyView
          presentation={{
            icon: "search",
            title: "No Journals Found",
            description: `OpenAlex has no journal matching “${data.query}”. Try a different title or an ISSN.`,
            showRetry: true,
            showPreferences: false,
          }}
          onRetry={retrySearch}
        />
      );
    }

    if (data?.status === "results") {
      return data.results.map((journal) => {
        const issn = journal.issnL ?? journal.issns[0];
        const homepage = toHttpUrl(journal.homepageUrl);
        const openAlexUrl = toHttpUrl(journal.id) ?? journal.id;

        return (
          <List.Item
            key={journal.id}
            id={journal.id}
            title={journal.displayName}
            subtitle={buildSearchRowSubtitle(journal)}
            icon={Icon.Book}
            detail={<JournalPreviewDetail source={journal} />}
            actions={
              <ActionPanel>
                <Action.Push
                  title="View Journal Details"
                  icon={Icon.Eye}
                  target={
                    <JournalDetails journal={journal} apiKey={apiKey ?? ""} navigationTitle={journal.displayName} />
                  }
                />
                <ActionPanel.Section>
                  <Action.OpenInBrowser title="Open in OpenAlex" url={openAlexUrl} icon={Icon.Globe} />
                  {homepage ? <Action.OpenInBrowser title="Open Homepage" url={homepage} icon={Icon.Link} /> : null}
                  {issn ? <Action.CopyToClipboard title="Copy ISSN" content={issn} icon={Icon.Clipboard} /> : null}
                  <Action
                    title="Copy JSON"
                    icon={Icon.Document}
                    onAction={() => copyJournalJson(journal, apiKey ?? "")}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      });
    }

    return (
      <StateEmptyView
        icon="search"
        title="Searching OpenAlex…"
        description={`Looking up journals for “${trimmedQuery}”.`}
      />
    );
  };

  return (
    <List
      isLoading={pendingDebounce || searching}
      isShowingDetail={showDetail}
      searchBarPlaceholder="Search by journal name or ISSN…"
      onSearchTextChange={setSearchText}
      throttle={false}
    >
      {renderContent()}
    </List>
  );
}
