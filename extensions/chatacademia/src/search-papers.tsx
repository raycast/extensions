import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchProps,
  List,
  Toast,
  getPreferenceValues,
  showToast,
} from "@raycast/api";
import { usePromise, withAccessToken } from "@raycast/utils";
import { useState } from "react";
import { PROVIDER_NAMES, PaperActions, paperMarkdown } from "./components/paper-actions";
import { SOURCE_PRESETS, searchPapers } from "./lib/api";
import { authorize, oauthClient } from "./lib/auth";
import { ErrorEmptyView, showError } from "./lib/feedback";
import { truncate } from "./lib/markdown";
import {
  addRecentSearch,
  clearRecentSearches,
  getRecentSearches,
  getSavedPapers,
  paperKey,
  removeRecentSearch,
} from "./lib/storage";
import type { Paper } from "./lib/types";
import { launchText } from "./lib/launch";

type LaunchContext = { query?: string; sources?: string };

function SearchPapers(props: LaunchProps<{ arguments: Arguments.SearchPapers; launchContext?: LaunchContext }>) {
  const initialQuery = (
    props.arguments.query ||
    props.launchContext?.query ||
    launchText(props.fallbackText, "Search Papers") ||
    ""
  ).trim();
  const [searchText, setSearchText] = useState(initialQuery);
  const [submitted, setSubmitted] = useState(initialQuery);
  const [sources, setSources] = useState(props.launchContext?.sources ?? getPreferenceValues<Preferences>().sources);
  const [showingDetail, setShowingDetail] = useState(true);
  const [offset, setOffset] = useState(0);

  const recent = usePromise(() => getRecentSearches("papers"));
  const saved = usePromise(getSavedPapers);
  const savedKeys = new Set((saved.data ?? []).map(paperKey));

  const search = usePromise(
    async (query: string, preset: string, start: number) => {
      if (!query) return undefined;
      const toast = await showToast({ style: Toast.Style.Animated, title: "Searching papers…" });
      const result = await searchPapers({ query, providers: SOURCE_PRESETS[preset]?.providers, offset: start });
      await addRecentSearch("papers", query);
      recent.revalidate();
      toast.style = Toast.Style.Success;
      toast.title = `${result.papers.length} papers`;
      toast.message = result.creditsCharged ? `${result.creditsCharged} credits used` : undefined;
      return result;
    },
    [submitted, sources, offset],
    {
      execute: Boolean(submitted),
      onError: (error) => showError(error, "Search failed"),
    },
  );

  const run = (query: string) => {
    const trimmed = query.trim();
    if (!trimmed) return;
    setSearchText(trimmed);
    // A new query starts from the first page (batched with the query change,
    // so only one search runs).
    setOffset(0);
    if (trimmed === submitted && offset === 0) search.revalidate();
    else setSubmitted(trimmed);
  };

  const pending = searchText.trim() && searchText.trim() !== submitted;
  const papers = search.data?.papers ?? [];

  return (
    <List
      isLoading={search.isLoading}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Type a topic or keywords, then press Enter"
      isShowingDetail={showingDetail && papers.length > 0 && !pending}
      throttle
      searchBarAccessory={
        <List.Dropdown
          tooltip="Databases"
          value={sources}
          onChange={(value) => {
            setSources(value);
            setOffset(0);
          }}
        >
          {Object.entries(SOURCE_PRESETS).map(([key, preset]) => (
            <List.Dropdown.Item key={key} title={preset.title} value={key} />
          ))}
        </List.Dropdown>
      }
    >
      {pending ? (
        <List.Section title="Search">
          <List.Item
            icon={Icon.MagnifyingGlass}
            title={`Search Papers for “${truncate(searchText.trim(), 80)}”`}
            subtitle={SOURCE_PRESETS[sources]?.title}
            accessories={[{ text: "Uses credits" }]}
            actions={
              <ActionPanel>
                <Action title="Search Papers" icon={Icon.MagnifyingGlass} onAction={() => run(searchText)} />
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}

      {!submitted || pending ? (
        <List.Section title="Recent Searches">
          {(recent.data ?? [])
            .filter((item) => !searchText || item.query.toLowerCase().includes(searchText.trim().toLowerCase()))
            .map((item) => (
              <List.Item
                key={item.query}
                icon={Icon.Clock}
                title={item.query}
                accessories={[{ date: new Date(item.at) }]}
                actions={
                  <ActionPanel>
                    <Action title="Search Again" icon={Icon.MagnifyingGlass} onAction={() => run(item.query)} />
                    <Action
                      title="Remove Recent Search"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={{ modifiers: ["ctrl"], key: "x" }}
                      onAction={async () => {
                        await removeRecentSearch(item);
                        recent.revalidate();
                      }}
                    />
                    <Action
                      title="Clear Recent Searches"
                      icon={Icon.XMarkCircle}
                      style={Action.Style.Destructive}
                      shortcut={{ modifiers: ["ctrl", "shift"], key: "x" }}
                      onAction={async () => {
                        await clearRecentSearches("papers");
                        recent.revalidate();
                      }}
                    />
                  </ActionPanel>
                }
              />
            ))}
        </List.Section>
      ) : null}

      {!pending && search.error && !search.isLoading ? (
        <ErrorEmptyView error={search.error} onRetry={search.revalidate} />
      ) : !pending && submitted && !search.isLoading && papers.length === 0 ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="No papers found"
          description="Try other keywords or databases."
        />
      ) : !submitted && !searchText ? (
        <List.EmptyView
          icon="icon.png"
          title="Search academic papers"
          description="Type a topic or keywords and press Enter. Each search uses a few ChatAcademia credits."
        />
      ) : null}

      {!pending && papers.length > 0 ? (
        <List.Section
          title={`Results for “${truncate(submitted, 60)}”`}
          subtitle={!showingDetail && search.data?.limitations?.length ? search.data.limitations[0] : undefined}
        >
          {papers.map((paper: Paper) => (
            <List.Item
              key={paper.id}
              icon={paper.evidenceAvailability === "abstract" ? Icon.Document : Icon.BlankDocument}
              title={paper.title}
              subtitle={showingDetail ? undefined : paper.authors.slice(0, 3).join(", ")}
              accessories={[
                ...(savedKeys.has(paperKey(paper))
                  ? [{ icon: { source: Icon.Bookmark, tintColor: Color.Blue }, tooltip: "Saved" }]
                  : []),
                ...(showingDetail ? [] : [{ tag: PROVIDER_NAMES[paper.provider] ?? paper.provider }]),
                { text: paper.year ? String(paper.year) : "n.d." },
              ]}
              detail={
                <List.Item.Detail
                  markdown={paperMarkdown(paper)}
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.Label
                        title="Year"
                        text={paper.year ? String(paper.year) : "Unknown"}
                      />
                      <List.Item.Detail.Metadata.TagList title="Source">
                        <List.Item.Detail.Metadata.TagList.Item
                          text={PROVIDER_NAMES[paper.provider] ?? paper.provider}
                        />
                      </List.Item.Detail.Metadata.TagList>
                      {paper.doi ? (
                        <List.Item.Detail.Metadata.Link
                          title="DOI"
                          text={paper.doi}
                          target={`https://doi.org/${paper.doi}`}
                        />
                      ) : null}
                      {paper.pdfUrl ? (
                        <List.Item.Detail.Metadata.Link title="PDF" text="Open PDF" target={paper.pdfUrl} />
                      ) : null}
                      <List.Item.Detail.Metadata.Label
                        title="Evidence"
                        text={paper.evidenceAvailability === "abstract" ? "Abstract" : "Metadata only"}
                      />
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <PaperActions
                  paper={paper}
                  saved={savedKeys.has(paperKey(paper))}
                  onSavedChange={saved.revalidate}
                  onToggleDetail={() => setShowingDetail((value) => !value)}
                  extra={
                    <>
                      <Action
                        title="Next Results"
                        icon={Icon.ArrowDown}
                        shortcut={{ modifiers: ["cmd"], key: "arrowDown" }}
                        onAction={() => setOffset((value) => Math.min(value + papers.length, 100))}
                      />
                      {offset > 0 ? (
                        <Action
                          title="Previous Results"
                          icon={Icon.ArrowUp}
                          shortcut={{ modifiers: ["cmd"], key: "arrowUp" }}
                          onAction={() => setOffset((value) => Math.max(value - papers.length, 0))}
                        />
                      ) : null}
                    </>
                  }
                />
              }
            />
          ))}
        </List.Section>
      ) : null}
    </List>
  );
}

export default withAccessToken({ authorize, client: oauthClient })(SearchPapers);
