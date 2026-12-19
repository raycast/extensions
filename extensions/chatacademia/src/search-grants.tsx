import { Action, ActionPanel, Color, Icon, LaunchProps, List, Toast, showToast, Keyboard } from "@raycast/api";
import { usePromise, withAccessToken } from "@raycast/utils";
import { useState } from "react";
import { ContinueInChatAcademiaAction, PROVIDER_NAMES } from "./components/paper-actions";
import { searchGrants } from "./lib/api";
import { authorize, oauthClient } from "./lib/auth";
import { ErrorEmptyView, showError } from "./lib/feedback";
import { truncate } from "./lib/markdown";
import { confirmDelete } from "./lib/confirm";
import { addRecentSearch, getRecentSearches, removeRecentSearch } from "./lib/storage";
import type { Grant, GrantProvider } from "./lib/types";
import { launchText } from "./lib/launch";

const GRANT_SOURCES: Record<string, { title: string; providers: GrantProvider[] }> = {
  open: { title: "Open Opportunities (Grants.gov)", providers: ["grants-gov"] },
  funded: { title: "Funded Projects (NIH, CORDIS, UKRI)", providers: ["nih-reporter", "cordis", "ukri"] },
  all: { title: "All Funding Sources", providers: ["grants-gov", "nih-reporter", "cordis", "ukri"] },
};

function grantMarkdown(grant: Grant): string {
  return [
    `## ${(grant.title ?? "Untitled grant").replace(/([#*_`])/g, "\\$1")}`,
    grant.agency ? `*${grant.agency}*` : "",
    grant.description ?? "_No description available from this source._",
  ]
    .filter(Boolean)
    .join("\n\n");
}

function grantPrompt(grant: Grant): string {
  return [
    `Help me assess my fit for this funding: "${grant.title ?? grant.id}"`,
    grant.agency ? `Agency: ${grant.agency}` : "",
    `Link: ${grant.url}`,
  ]
    .filter(Boolean)
    .join("\n");
}

function SearchGrants(props: LaunchProps<{ arguments: Arguments.SearchGrants; launchContext?: { query?: string } }>) {
  const initial = (
    props.arguments.query ||
    props.launchContext?.query ||
    launchText(props.fallbackText, "Search Grants") ||
    ""
  ).trim();
  const [searchText, setSearchText] = useState(initial);
  const [submitted, setSubmitted] = useState(initial);
  const [source, setSource] = useState("open");
  const recent = usePromise(() => getRecentSearches("grants"));

  const search = usePromise(
    async (query: string, key: string) => {
      if (!query) return undefined;
      const toast = await showToast({ style: Toast.Style.Animated, title: "Searching funding…" });
      const result = await searchGrants({ query, providers: GRANT_SOURCES[key].providers });
      await addRecentSearch("grants", query);
      recent.revalidate();
      toast.style = Toast.Style.Success;
      toast.title = `${result.grants.length} results`;
      toast.message = result.creditsCharged ? `${result.creditsCharged} credits used` : undefined;
      return result;
    },
    [submitted, source],
    { execute: Boolean(submitted), onError: (error) => showError(error, "Search failed") },
  );

  const run = (query: string) => {
    const trimmed = query.trim();
    if (!trimmed) return;
    setSearchText(trimmed);
    if (trimmed === submitted) search.revalidate();
    else setSubmitted(trimmed);
  };
  const pending = searchText.trim() && searchText.trim() !== submitted;
  const grants = search.data?.grants ?? [];

  return (
    <List
      isLoading={search.isLoading}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Type a research area, then press Enter"
      isShowingDetail={grants.length > 0 && !pending}
      searchBarAccessory={
        <List.Dropdown tooltip="Funding Sources" value={source} onChange={setSource}>
          {Object.entries(GRANT_SOURCES).map(([key, item]) => (
            <List.Dropdown.Item key={key} title={item.title} value={key} />
          ))}
        </List.Dropdown>
      }
    >
      {pending ? (
        <List.Item
          icon={Icon.MagnifyingGlass}
          title={`Search Funding for “${truncate(searchText.trim(), 80)}”`}
          subtitle={GRANT_SOURCES[source].title}
          accessories={[{ text: "Uses credits" }]}
          actions={
            <ActionPanel>
              <Action title="Search Funding" icon={Icon.MagnifyingGlass} onAction={() => run(searchText)} />
            </ActionPanel>
          }
        />
      ) : null}
      {!submitted || pending ? (
        <List.Section title="Recent Searches">
          {(recent.data ?? []).map((item) => (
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
                      if (!(await confirmDelete("Remove this recent search?", `“${item.query}” is removed.`))) return;
                      await removeRecentSearch(item);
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
      ) : !pending && submitted && !search.isLoading && grants.length === 0 ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="No funding found"
          description="Try broader keywords or another source."
        />
      ) : !submitted && !searchText ? (
        <List.EmptyView
          icon="icon.png"
          title="Search grants and funded projects"
          description="Grants.gov lists open opportunities; NIH RePORTER, CORDIS and UKRI list funded projects."
        />
      ) : null}
      {!pending && grants.length > 0 ? (
        <List.Section title={`Results for “${truncate(submitted, 60)}”`}>
          {grants.map((grant) => (
            <List.Item
              key={grant.id}
              icon={grant.kind === "opportunity" ? { source: Icon.Coins, tintColor: Color.Green } : Icon.Building}
              title={grant.title ?? "Untitled grant"}
              accessories={[{ text: grant.closeDate ?? undefined }]}
              detail={
                <List.Item.Detail
                  markdown={grantMarkdown(grant)}
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.TagList title="Type">
                        <List.Item.Detail.Metadata.TagList.Item
                          text={grant.kind === "opportunity" ? "Opportunity" : "Funded project"}
                          color={grant.kind === "opportunity" ? Color.Green : Color.SecondaryText}
                        />
                      </List.Item.Detail.Metadata.TagList>
                      <List.Item.Detail.Metadata.Label title="Agency" text={grant.agency ?? "Unknown"} />
                      <List.Item.Detail.Metadata.Label title="Closes" text={grant.closeDate ?? "Not listed"} />
                      <List.Item.Detail.Metadata.Label
                        title="Source"
                        text={PROVIDER_NAMES[grant.provider] ?? grant.provider}
                      />
                      <List.Item.Detail.Metadata.Link title="Link" text="Open" target={grant.url} />
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  <Action.OpenInBrowser title="Open Grant" url={grant.url} />
                  <Action.CopyToClipboard title="Copy Link" content={grant.url} />
                  <Action.CopyToClipboard
                    title="Copy Summary"
                    content={[grant.title, grant.agency, grant.closeDate ? `Closes ${grant.closeDate}` : "", grant.url]
                      .filter(Boolean)
                      .join("\n")}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                  <Action.Paste
                    title="Paste Link"
                    content={grant.url}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
                  />
                  <ContinueInChatAcademiaAction text={grantPrompt(grant)} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : null}
    </List>
  );
}

export default withAccessToken({ authorize, client: oauthClient })(SearchGrants);
