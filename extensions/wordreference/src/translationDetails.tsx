import { Action, ActionPanel, Detail, List } from "@raycast/api";
import { useWordTranslation } from "./hooks/wordTranslation";

export function WordTranslation({ word, dictionary }: { word: string; dictionary: string }) {
  const { isLoading, markdown, url } = useWordTranslation({ word, dictionary });

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={word}
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser url={url} />
        </ActionPanel>
      }
    />
  );
}

export function TranslationPreview({ word, dictionary }: { word: string; dictionary: string }) {
  const { isLoading, markdown } = useWordTranslation({ word, dictionary, waitForSelectionToSettle: true });

  return <List.Item.Detail isLoading={isLoading} markdown={markdown} />;
}
