import { Detail } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { errorText, motif, shownByView } from "../lib/cli";
import { codeBlock, isCutShort, plain, sourceFiles } from "../lib/prompt";
import type { Card, SourceResponse } from "../lib/types";
import { ComponentActions } from "./ComponentActions";
import { RetryAction } from "./EmptyState";

/** The component's primary source files as code blocks. */
export function SourceView({ card, onChange }: { card: Card; onChange?: () => void }) {
  const [favourite, setFavourite] = useState(card.favourite);
  // Not cached between launches: sources are large and quick to read again.
  const read = (id: string) => motif<SourceResponse>(["source", id]);
  const { data, isLoading, error, revalidate } = usePromise(read, [card.id], { onError: shownByView });

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={`${card.name} Source`}
      markdown={error ? `**Could not read the source.** ${errorText(error)}` : data && sourceMarkdown(card, data)}
      actions={
        <ComponentActions
          card={{ ...card, favourite }}
          within="source"
          source={data}
          onChange={onChange}
          onFavouriteChange={(next) => {
            setFavourite(next);
            onChange?.();
          }}
          before={error && <RetryAction onRetry={revalidate} />}
        />
      }
    />
  );
}

function sourceMarkdown(card: Card, source: SourceResponse): string {
  const files = sourceFiles(source);
  return [
    `# ${plain(card.name)}`,
    `> ${plain(source.licenseGuidance)}`,
    ...(isCutShort(source) ? ["_Some files are cut short. Open Source on the Web (⇧⌘L) shows them in full._"] : []),
    ...(files.length === 0 ? ["None of its files can be read as text."] : []),
    ...files.map((file) => `### ${plain(file.label)}\n\n${codeBlock(file.content, file.language)}`),
  ].join("\n\n");
}
