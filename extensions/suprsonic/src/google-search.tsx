import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { ConnectView } from "./components/ConnectView";
import { CreditsExhaustedView } from "./components/CreditsExhaustedView";
import { callAgent, resolveApiKey, SuprsonicApiError } from "./lib/suprsonic";

interface SearchHit {
  title?: string;
  url?: string;
  link?: string;
  snippet?: string;
  description?: string;
}

interface SearchResponse {
  results?: SearchHit[];
  organic_results?: SearchHit[];
}

interface ScrapeResult {
  markdown?: string;
  content?: string;
}

function ScrapedArticleView({ url, title }: { url: string; title: string }) {
  const { data, isLoading, error } = usePromise(
    async (targetUrl: string): Promise<string> => {
      const res = await callAgent<ScrapeResult>("scrape", {
        url: targetUrl,
        output: "markdown",
      });
      return (
        res.data.markdown ||
        res.data.content ||
        JSON.stringify(res.data, null, 2)
      );
    },
    [url],
  );

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={title}
      markdown={
        error ? `Error scraping page: ${error.message}` : data || "Loading..."
      }
      actions={
        <ActionPanel>
          {data && (
            <Action.CopyToClipboard title="Copy Markdown" content={data} />
          )}
          {data && <Action.Paste title="Paste Markdown" content={data} />}
          <Action.OpenInBrowser title="Open in Browser" url={url} />
        </ActionPanel>
      }
    />
  );
}

export default function GoogleSearchCommand() {
  const { push, pop } = useNavigation();
  const {
    data: apiKey,
    isLoading: checkingKey,
    revalidate,
  } = usePromise(resolveApiKey, []);
  const [query, setQuery] = useState("");
  const [searchedQuery, setSearchedQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const requestSeqRef = useRef(0);
  const inFlightQueryRef = useRef<string | null>(null);
  const latestQueryRef = useRef("");

  if (!checkingKey && !apiKey) {
    return <ConnectView onConnected={revalidate} />;
  }

  function handleQueryChange(next: string) {
    setQuery(next);
    const trimmed = next.trim();
    latestQueryRef.current = trimmed;
    if (inFlightQueryRef.current && trimmed !== inFlightQueryRef.current) {
      requestSeqRef.current += 1;
      inFlightQueryRef.current = null;
      setIsSearching(false);
    }
    if (trimmed !== searchedQuery) {
      setHits([]);
    }
  }

  async function runSearch(searchQuery: string) {
    const clean = searchQuery.trim();
    if (!clean) return;
    if (inFlightQueryRef.current === clean) return;
    const reqId = requestSeqRef.current + 1;
    requestSeqRef.current = reqId;
    inFlightQueryRef.current = clean;
    setIsSearching(true);
    try {
      const { data } = await callAgent<SearchResponse>("search", {
        query: clean,
        num_results: 10,
        mode: "serp",
      });
      if (requestSeqRef.current !== reqId || latestQueryRef.current !== clean) {
        return;
      }
      const items = data.results || data.organic_results || [];
      setSearchedQuery(clean);
      setHits(items);
      if (items.length === 0) {
        await showToast({
          style: Toast.Style.Animated,
          title: "No results found",
        });
      }
    } catch (err) {
      if (requestSeqRef.current !== reqId) return;
      if (err instanceof SuprsonicApiError && err.status === 402) {
        push(
          <CreditsExhaustedView
            message={err.message}
            links={err.billingLinks}
            onRetry={() => {
              pop();
              void runSearch(clean);
            }}
          />,
        );
        return;
      }
      await showFailureToast(err, { title: "Search failed" });
    } finally {
      if (requestSeqRef.current === reqId) {
        inFlightQueryRef.current = null;
        setIsSearching(false);
      }
    }
  }

  return (
    <List
      isLoading={checkingKey || isSearching}
      filtering={false}
      searchText={query}
      onSearchTextChange={handleQueryChange}
      searchBarPlaceholder="Type a Google search query and press Enter..."
      actions={
        <ActionPanel>
          <Action
            title="Search Google"
            icon={Icon.MagnifyingGlass}
            onAction={() => runSearch(query)}
          />
        </ActionPanel>
      }
    >
      {hits.length === 0 ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={
            query.trim()
              ? `Press Enter to search "${query.trim()}"`
              : "Search Google via Suprsonic"
          }
          description="Live Google SERP results (1 credit per query). Open links or scrape any result to Markdown."
          actions={
            <ActionPanel>
              <Action
                title="Search Google"
                icon={Icon.MagnifyingGlass}
                onAction={() => runSearch(query)}
              />
            </ActionPanel>
          }
        />
      ) : (
        hits.map((hit, idx) => {
          const url = hit.url || hit.link || "";
          const title = hit.title || url || `Result ${idx + 1}`;
          const snippet = hit.snippet || hit.description || "";
          return (
            <List.Item
              key={`${url}-${idx}`}
              title={title}
              subtitle={snippet}
              accessories={[
                { text: url.replace(/^https?:\/\//, "").split("/")[0] || "" },
              ]}
              actions={
                <ActionPanel>
                  {url && (
                    <Action.OpenInBrowser title="Open in Browser" url={url} />
                  )}
                  {url && (
                    <Action.Push
                      title="Scrape Result to Markdown"
                      icon={Icon.Document}
                      target={<ScrapedArticleView url={url} title={title} />}
                    />
                  )}
                  {url && (
                    <Action.CopyToClipboard title="Copy URL" content={url} />
                  )}
                  <Action
                    title="Run New Search"
                    icon={Icon.MagnifyingGlass}
                    onAction={() => runSearch(query)}
                  />
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}
