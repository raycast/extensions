import { Action, ActionPanel, Color, Detail, Icon, Keyboard, List } from "@raycast/api";
import { useState } from "react";
import { Article, articleAppUrl, siteLabel, useArticle, useArticles, useSites } from "./lib/api";
import { LoadErrorActions } from "./lib/load-error-actions";

const STATUS_COLORS: Record<string, Color> = {
  published: Color.Green,
  approved: Color.Blue,
  scheduled: Color.Purple,
  review: Color.Orange,
  failed: Color.Red,
  error: Color.Red,
};

function statusTag(status?: string): List.Item.Accessory {
  const value = status || "unknown";
  return { tag: { value, color: STATUS_COLORS[value] ?? Color.SecondaryText } };
}

function formatDate(value?: string): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toLocaleDateString("en-US", { dateStyle: "medium" });
}

function ArticleDetail(props: { article: Article }) {
  const { data, isLoading } = useArticle(props.article.id);
  const article = data?.article ?? props.article;
  const published = data?.publications?.find((p) => p.url);
  const markdown = [
    `# ${article.title || article.keyword || "Untitled"}`,
    article.meta_description ? `> ${article.meta_description}` : "_No meta description yet._",
    article.error ? `**Error:** ${article.error}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  return (
    <Detail
      navigationTitle={article.title || article.keyword}
      isLoading={isLoading}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item
              text={article.status || "unknown"}
              color={STATUS_COLORS[article.status ?? ""] ?? Color.SecondaryText}
            />
          </Detail.Metadata.TagList>
          {article.keyword ? <Detail.Metadata.Label title="Keyword" text={article.keyword} /> : null}
          {article.meta_title ? <Detail.Metadata.Label title="Meta Title" text={article.meta_title} /> : null}
          {article.word_count ? <Detail.Metadata.Label title="Words" text={String(article.word_count)} /> : null}
          {formatDate(article.scheduled_for) ? (
            <Detail.Metadata.Label title="Scheduled" text={formatDate(article.scheduled_for)} />
          ) : null}
          {formatDate(article.published_at) ? (
            <Detail.Metadata.Label title="Published" text={formatDate(article.published_at)} />
          ) : null}
          {published?.url ? (
            <Detail.Metadata.Link title="Live URL" target={published.url} text={published.url} />
          ) : null}
        </Detail.Metadata>
      }
      actions={<ArticleActions article={article} liveUrl={published?.url} />}
    />
  );
}

function ArticleActions(props: { article: Article; liveUrl?: string; showDetail?: boolean }) {
  const appUrl = articleAppUrl(props.article);
  return (
    <ActionPanel>
      {props.showDetail ? (
        <Action.Push title="Show Details" icon={Icon.Sidebar} target={<ArticleDetail article={props.article} />} />
      ) : null}
      <Action.OpenInBrowser title="Open in Polar Rank" url={appUrl} />
      {props.liveUrl ? <Action.OpenInBrowser title="Open Published Article" url={props.liveUrl} /> : null}
      <Action.CopyToClipboard
        title={props.liveUrl ? "Copy Published URL" : "Copy Polar Rank URL"}
        content={props.liveUrl ?? appUrl}
        shortcut={Keyboard.Shortcut.Common.Copy}
      />
      {props.article.title ? (
        <Action.CopyToClipboard
          title="Copy Title"
          content={props.article.title}
          shortcut={{
            macOS: { modifiers: ["cmd", "shift"], key: "t" },
            Windows: { modifiers: ["ctrl", "shift"], key: "t" },
          }}
        />
      ) : null}
    </ActionPanel>
  );
}

export default function Command() {
  const [siteId, setSiteId] = useState<string>();
  const { data: sites, isLoading: sitesLoading, error: sitesError, revalidate: reloadSites } = useSites();
  const {
    data: articles,
    isLoading: articlesLoading,
    error: articlesError,
    revalidate: reloadArticles,
  } = useArticles(siteId);
  const error = sitesError ?? articlesError;
  const visibleArticles = error ? [] : articles;

  return (
    <List
      isLoading={sitesLoading || articlesLoading}
      searchBarPlaceholder="Search articles by title or keyword"
      searchBarAccessory={
        <List.Dropdown tooltip="Site" storeValue onChange={setSiteId}>
          {sites.map((site) => (
            <List.Dropdown.Item key={site.id} value={site.id} title={siteLabel(site)} />
          ))}
        </List.Dropdown>
      }
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={sitesError ? "Could not load sites" : "Could not load articles"}
          description={error.message}
          actions={<LoadErrorActions onRetry={sitesError ? reloadSites : reloadArticles} />}
        />
      ) : !sitesLoading && sites.length === 0 ? (
        <List.EmptyView
          title="No sites yet"
          description="Add a site at polarrank.ai to start getting articles."
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Add a Site" url="https://polarrank.ai/app/new" />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView title="No articles" description="Use Write Article to start one for this site." />
      )}
      {visibleArticles.map((article) => (
        <List.Item
          key={article.id}
          icon={Icon.Document}
          title={article.title || article.keyword || "Untitled"}
          subtitle={article.title && article.keyword ? article.keyword : undefined}
          keywords={article.keyword ? [article.keyword] : undefined}
          accessories={[
            ...(formatDate(article.published_at ?? article.scheduled_for ?? article.created_at)
              ? [{ text: formatDate(article.published_at ?? article.scheduled_for ?? article.created_at) }]
              : []),
            statusTag(article.status),
          ]}
          actions={<ArticleActions article={article} showDetail />}
        />
      ))}
    </List>
  );
}
