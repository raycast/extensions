import { useCallback, useRef } from "react";
import { Detail } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import type { ReactNode } from "react";
import { toOpenAlexError, type JournalSource } from "../lib/openalex.ts";
import { buildJournalMarkdown, buildJournalPreviewMarkdown, describeOpenAlexError } from "../lib/presentation.ts";
import { getJournalByIssn } from "../lib/service.ts";
import { JournalActions } from "./journal-actions.tsx";

interface JournalDetailsProps {
  journal: JournalSource;
  apiKey: string;
  /** Title shown in the navigation bar; omit on root views. */
  navigationTitle?: string;
  extraActions?: ReactNode;
  /** Loading state owned by the parent view, shown on top of the screen. */
  isLoading?: boolean;
}

/**
 * Full journal details screen. Accepts a lightweight search result and loads
 * the complete record by ISSN, or renders a record that is already complete.
 */
export function JournalDetails({
  journal,
  apiKey,
  navigationTitle,
  extraActions,
  isLoading: isParentLoading = false,
}: JournalDetailsProps) {
  const abortable = useRef<AbortController>(null);
  const detailLevel = journal.detailLevel;
  const issn = journal.issnL ?? journal.issns[0];
  const needsFetch = detailLevel !== "full" && Boolean(issn) && apiKey.length > 0;

  const {
    data: loaded,
    error: loadError,
    isLoading: isFetching,
    revalidate,
  } = usePromise(
    (issn: string, key: string) => getJournalByIssn(issn, { apiKey: key, signal: abortable.current?.signal }),
    [issn ?? "", apiKey],
    {
      execute: needsFetch,
      abortable,
      failureToastOptions: { title: "Could Not Load Journal Details" },
    },
  );

  const retry = useCallback(async () => {
    await revalidate();
  }, [revalidate]);

  const fullJournal = detailLevel === "full" ? journal : loaded;
  const error = loadError ? toOpenAlexError(loadError) : undefined;
  const current = fullJournal ?? journal;
  const isLoading = isParentLoading || (needsFetch && isFetching);
  const markdown = fullJournal
    ? buildJournalMarkdown(fullJournal)
    : error
      ? `**Could not load full journal details.** ${describeOpenAlexError(error).description}\n\n${buildJournalPreviewMarkdown(current)}`
      : buildJournalPreviewMarkdown(current);

  return (
    <Detail
      navigationTitle={navigationTitle}
      isLoading={isLoading}
      markdown={markdown}
      actions={
        <JournalActions
          journal={current}
          apiKey={apiKey}
          onRetry={error ? retry : undefined}
          extraActions={extraActions}
        />
      }
    />
  );
}
