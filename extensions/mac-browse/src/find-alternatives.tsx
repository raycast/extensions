import { Action, ActionPanel, Icon, Image, List } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { useState } from "react";
import { AppList } from "./app-list";
import { ErrorView } from "./error-view";
import { HEADERS, PopularApp, SITE, SearchResponse, absolute } from "./api";

export default function FindAlternatives() {
  const [query, setQuery] = useState("");
  const needle = query.trim();
  const popular = useFetch<{ items: PopularApp[] }>(`${SITE}/api/alternatives`, { headers: HEADERS });
  const search = useFetch<SearchResponse>(`${SITE}/api/search?q=${encodeURIComponent(needle)}`, {
    headers: HEADERS,
    execute: needle.length > 0,
    keepPreviousData: true,
  });

  const lower = needle.toLowerCase();
  const famous = (popular.data?.items ?? []).filter((p) => !lower || p.name.toLowerCase().includes(lower));
  const listed = needle ? (search.data?.items ?? []) : [];

  return (
    <List
      isLoading={popular.isLoading || (needle.length > 0 && search.isLoading)}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Name an app, such as Bartender or CleanMyMac…"
      throttle
    >
      {needle && search.error ? (
        <ErrorView error={search.error} onRetry={search.revalidate} />
      ) : popular.error ? (
        <ErrorView error={popular.error} onRetry={popular.revalidate} />
      ) : (
        <List.EmptyView title="No app by that name" description="Try the name of an app you use now." />
      )}
      <List.Section title="Popular Apps">
        {famous.map((p) => (
          <List.Item
            key={p.slug}
            title={p.name}
            subtitle={p.does}
            icon={Icon.Shuffle}
            accessories={[{ text: `${p.count} alternatives` }]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Show Alternatives"
                  icon={Icon.List}
                  target={
                    <AppList url={`${SITE}/api/alternatives?popular=${p.slug}`} title={`${p.name} Alternatives`} />
                  }
                />
                <Action.OpenInBrowser title="Open on Mac Browse" url={absolute(p.href)} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Apps on Mac Browse">
        {listed.map((app) => (
          <List.Item
            key={app.id}
            title={app.name}
            subtitle={app.tagline}
            icon={app.icon ? { source: absolute(app.icon.url), mask: Image.Mask.RoundedRectangle } : Icon.AppWindow}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Show Alternatives"
                  icon={Icon.List}
                  target={
                    <AppList
                      url={`${SITE}/api/alternatives?app=${encodeURIComponent(app.slug)}`}
                      title={`${app.name} Alternatives`}
                      empty={`No alternatives to ${app.name} yet`}
                    />
                  }
                />
                <Action.OpenInBrowser title="Open on Mac Browse" url={absolute(app.href)} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
