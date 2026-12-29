import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { useFetch, usePromise } from "@raycast/utils";
import { useState } from "react";

export default function Command(props: { arguments: Arguments.Index }) {
  const [searchText, setSearchText] = useState(props.arguments.query ?? "");
  const { isLoading, data } = useSuggestions(searchText);

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search Urban Dictionary"
      throttle
      searchText={searchText}
    >
      <List.Section title="Suggestions" subtitle={`${data?.length ?? 0}`}>
        {data?.map((searchResult) => (
          <SearchListItem key={searchResult.preview} searchResult={searchResult} />
        ))}
      </List.Section>
    </List>
  );
}

function SearchListItem({ searchResult }: { searchResult: UrbanAutocompleteResponseItem }) {
  return (
    <List.Item
      title={searchResult.term}
      subtitle={searchResult.preview}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.Push title="See Results" icon={Icon.Sidebar} target={<ItemDetails term={searchResult.term} />} />
            <Action.OpenInBrowser url={`https://www.urbandictionary.com/define.php?term=${searchResult.term}`} />
            <Action.CopyToClipboard
              title={`Copy "${searchResult.term}" to Clipboard`}
              content={searchResult.term}
              shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function getDefinitions(term: string) {
  return async ({ page, cursor }: { page: number; cursor?: number[] }) => {
    const params = new URLSearchParams({ term, page: String(page + 1) });
    const response = await fetch(`https://api.urbandictionary.com/v0/define?${params}`);
    if (!response.ok) throw new Error(response.statusText);

    const { list } = (await response.json()) as { list: UrbanDefineResponseItem[] };
    const seen = new Set(page === 0 ? [] : cursor);
    const data = list.filter(({ defid }) => {
      if (seen.has(defid)) return false;
      seen.add(defid);
      return true;
    });
    return { data, hasMore: data.length > 0, cursor: [...seen] };
  };
}

function ItemDetails({ term }: { term: string }) {
  const { isLoading, data, pagination, error, revalidate } = usePromise(getDefinitions, [term]);
  const retry = (
    <ActionPanel>
      <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
    </ActionPanel>
  );
  return (
    <List
      isLoading={isLoading}
      pagination={error ? undefined : pagination}
      searchBarPlaceholder={`Definitions for "${term}"`}
      isShowingDetail
      filtering={true}
      navigationTitle="Show Definitions"
    >
      {error && !data?.length && (
        <List.EmptyView
          title="Could Not Load Definitions"
          description={error.message}
          icon={Icon.ExclamationMark}
          actions={retry}
        />
      )}
      {error && !!data?.length && (
        <List.Item title="Could Not Load More Definitions" icon={Icon.ExclamationMark} actions={retry} />
      )}
      <List.Section title="Results" subtitle={`${data?.length ?? 0}`}>
        {data?.map((result) => (
          <List.Item
            key={result.defid}
            title={result.definition}
            detail={
              <List.Item.Detail
                markdown={getMarkdown(result)}
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label title="Thumbs Up" text={result.thumbs_up.toString()} />
                    <List.Item.Detail.Metadata.Label title="Thumbs Down" text={result.thumbs_down.toString()} />
                    <List.Item.Detail.Metadata.Separator />
                    <List.Item.Detail.Metadata.Label title="Author" text={result.author} />
                    <List.Item.Detail.Metadata.Label
                      title="Date"
                      text={new Date(result.written_on).toLocaleDateString()}
                    />
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action.OpenInBrowser url={`https://www.urbandictionary.com/define.php?term=${term}`} />
                  <Action.CopyToClipboard
                    title={`Copy "${term}" to Clipboard`}
                    content={term}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

function makeLinks(string: string) {
  return string.replace(
    /\[(.*?)\]/gm,
    (match, term) => `[${term}](https://www.urbandictionary.com/define.php?term=${term.replace(/\s/g, "+")})`,
  );
}

function getMarkdown(result: UrbanDefineResponseItem) {
  return `
${makeLinks(result.definition)}
> ${makeLinks(result.example.replace(/\r?\n/gm, "\n> "))}
`;
}

function useSuggestions(initial: string) {
  const params = new URLSearchParams({ term: initial });
  return useFetch(`https://api.urbandictionary.com/v0/autocomplete-extra?${params}`, {
    parseResponse: async (response) => {
      if (!response.ok) throw new Error(response.statusText);
      const json = (await response.json()) as { results: UrbanAutocompleteResponseItem[] };
      return json.results;
    },
    keepPreviousData: true,
    execute: initial !== "",
  });
}

type UrbanAutocompleteResponseItem = {
  preview: string;
  term: string;
};

type UrbanDefineResponseItem = {
  definition: string;
  permalink: string;
  thumbs_up: number;
  author: string;
  word: string;
  defid: number;
  current_vote: string;
  written_on: string;
  example: string;
  thumbs_down: number;
};
