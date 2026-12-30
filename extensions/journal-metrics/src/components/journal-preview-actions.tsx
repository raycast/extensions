import { Action, ActionPanel, Icon } from "@raycast/api";
import { toHttpUrl } from "../lib/format.ts";
import type { JournalSource } from "../lib/openalex.ts";
import { JournalDetails } from "./journal-details.tsx";
import { copyJournalJson } from "./journal-actions.tsx";

interface JournalPreviewActionsProps {
  journal: JournalSource;
  apiKey: string;
  onReadAgain?: () => void | Promise<void>;
  onSearchJournals?: () => void | Promise<void>;
}

/** Action panel for a journal row: details first, then the open and copy actions. */
export function JournalPreviewActions({ journal, apiKey, onReadAgain, onSearchJournals }: JournalPreviewActionsProps) {
  const issn = journal.issnL ?? journal.issns[0];
  const homepage = toHttpUrl(journal.homepageUrl);
  const openAlexUrl = toHttpUrl(journal.id) ?? journal.id;

  return (
    <ActionPanel>
      <Action.Push
        title="View Journal Details"
        icon={Icon.Eye}
        target={<JournalDetails journal={journal} apiKey={apiKey} navigationTitle={journal.displayName} />}
      />
      <ActionPanel.Section>
        <Action.OpenInBrowser title="Open in OpenAlex" url={openAlexUrl} icon={Icon.Globe} />
        {homepage ? <Action.OpenInBrowser title="Open Homepage" url={homepage} icon={Icon.Link} /> : null}
        {issn ? <Action.CopyToClipboard title="Copy ISSN" content={issn} icon={Icon.Clipboard} /> : null}
        <Action title="Copy JSON" icon={Icon.Document} onAction={() => copyJournalJson(journal, apiKey)} />
      </ActionPanel.Section>
      {onReadAgain || onSearchJournals ? (
        <ActionPanel.Section>
          {onReadAgain ? (
            <Action title="Read Selected Text Again" icon={Icon.TextSelection} onAction={onReadAgain} />
          ) : null}
          {onSearchJournals ? (
            <Action title="Search Journals" icon={Icon.MagnifyingGlass} onAction={onSearchJournals} />
          ) : null}
        </ActionPanel.Section>
      ) : null}
    </ActionPanel>
  );
}
