import { Action, ActionPanel, Clipboard, Icon, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import type { ReactNode } from "react";
import { toHttpUrl } from "../lib/format.ts";
import type { JournalSource } from "../lib/openalex.ts";
import { getJournalByIssn } from "../lib/service.ts";

interface JournalActionsProps {
  journal: JournalSource;
  apiKey: string;
  onRetry?: () => void | Promise<void>;
  extraActions?: ReactNode;
}

export async function copyJournalJson(journal: JournalSource, apiKey: string): Promise<void> {
  try {
    let journalToCopy = journal;
    const issn = journal.issnL ?? journal.issns[0];
    if (journal.detailLevel !== "full" && issn) {
      journalToCopy = await getJournalByIssn(issn, { apiKey });
    }
    await Clipboard.copy(JSON.stringify(journalToCopy.raw, null, 2));
    await showToast({ style: Toast.Style.Success, title: "Copied JSON to Clipboard" });
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Copy JSON" });
  }
}

export function JournalActions({ journal, apiKey, onRetry, extraActions }: JournalActionsProps) {
  const issn = journal.issnL ?? journal.issns[0];
  const homepage = toHttpUrl(journal.homepageUrl);
  const openAlexUrl = toHttpUrl(journal.id) ?? journal.id;

  return (
    <ActionPanel>
      <ActionPanel.Section>
        <Action.OpenInBrowser title="Open in OpenAlex" url={openAlexUrl} icon={Icon.Globe} />
        {homepage ? <Action.OpenInBrowser title="Open Homepage" url={homepage} icon={Icon.Link} /> : null}
        {issn ? <Action.CopyToClipboard title="Copy ISSN" content={issn} icon={Icon.Clipboard} /> : null}
        <Action title="Copy JSON" icon={Icon.Document} onAction={() => copyJournalJson(journal, apiKey)} />
      </ActionPanel.Section>
      {onRetry || extraActions ? (
        <ActionPanel.Section>
          {onRetry ? <Action title="Retry" icon={Icon.ArrowClockwise} onAction={onRetry} /> : null}
          {extraActions}
        </ActionPanel.Section>
      ) : null}
    </ActionPanel>
  );
}
