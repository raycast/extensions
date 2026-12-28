import { Detail, List } from "@raycast/api";
import { DASH, formatCountry, formatSourceType } from "../lib/format.ts";
import type { JournalSource } from "../lib/openalex.ts";
import { buildJournalPreviewMarkdown } from "../lib/presentation.ts";

interface JournalPreviewDetailProps {
  source: JournalSource;
}

/** Compact card shown beside the search results: title, three key metrics, and basic identity. */
export function JournalPreviewDetail({ source }: JournalPreviewDetailProps) {
  return (
    <List.Item.Detail
      markdown={buildJournalPreviewMarkdown(source)}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Publisher" text={source.publisher ?? DASH} />
          <Detail.Metadata.Label title="Country" text={formatCountry(source.countryCode)} />
          <Detail.Metadata.Label title="Type" text={formatSourceType(source.type)} />
        </Detail.Metadata>
      }
    />
  );
}
