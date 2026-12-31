import { ActionPanel, Action, List, Icon } from "@raycast/api";
import { memo } from "react";
import { Article } from "../api/type";
import { getArticleId } from "../api/client";
import {
  buildDetailMarkdown,
  cleanDescription,
  extractTags,
  formatAuthors,
  getArticleIcon,
  getArticleUrl,
  stripHtml,
  DEFAULT_METADATA_PLACEHOLDER,
  resolvePublishedDate,
} from "../utils/article";
import { TRANSPARENT_PIXEL } from "../utils/sidePhoto";
import { opensArticlesInRaycast } from "../preferences";
import {
  COPY_TITLE_SHORTCUT,
  COPY_URL_SHORTCUT,
  REFRESH_SHORTCUT,
} from "../shortcuts";
import { ReadArticle } from "./ReadArticle";
import { MAX_TAGS, SUMMARY_PLACEHOLDER, UNTITLED_ARTICLE } from "../constants";

interface ArticleListItemProps {
  article: Article;
  enrichedArticle?: Article;
  isLoadingDetail?: boolean;
  onRefresh: () => void;
}

/**
 * A row without text has no height. Raycast shades every other row, so one of
 * these before each visible row takes the shade and leaves them all plain.
 */
function HiddenRow() {
  return <List.Item.Detail.Metadata.Label title="" />;
}

/**
 * Moves the rows below it 24pt down, closer to the action bar. Raycast fixes
 * where the first row starts and has no spacing option, but a row without text
 * is as tall as what it holds: 16pt for an icon, 8pt for an empty tag list.
 * Measured in Raycast 2.16.2.
 */
function MetadataSpacer() {
  return (
    <>
      <HiddenRow />
      <List.Item.Detail.Metadata.Label
        title=""
        icon={{ source: TRANSPARENT_PIXEL }}
      />
      <HiddenRow />
      <List.Item.Detail.Metadata.TagList title="">
        {[]}
      </List.Item.Detail.Metadata.TagList>
    </>
  );
}

function ArticleListItemComponent({
  article,
  enrichedArticle,
  isLoadingDetail,
  onRefresh,
}: ArticleListItemProps) {
  const cleanTitle =
    (article.titulo ? stripHtml(article.titulo) : "") || UNTITLED_ARTICLE;
  const articleUrl = getArticleUrl(article);
  const articleId = getArticleId(article);
  const itemId = String(article.id);

  const authorText = formatAuthors(enrichedArticle?.autores ?? article.autores);
  const extractedTags = extractTags(
    enrichedArticle?.tags ?? article.tags,
  ).slice(0, MAX_TAGS);

  const summarySource = enrichedArticle?.descricao ?? article.descricao;
  const summary = stripHtml(cleanDescription(summarySource));
  const publishedDate = resolvePublishedDate(enrichedArticle ?? article);

  const icon = getArticleIcon(article);
  const detailMarkdown = buildDetailMarkdown(
    article,
    cleanTitle,
    summary || SUMMARY_PLACEHOLDER,
  );

  // Raycast runs the first action on Enter and the second on Cmd Enter.
  const openActions = [
    <Action.Push
      key="read"
      title="Read Article"
      icon={Icon.Book}
      target={
        <ReadArticle
          article={{
            ...article,
            autores: enrichedArticle?.autores ?? article.autores,
            descricao: summarySource,
          }}
        />
      }
    />,
    <Action.OpenInBrowser
      key="browser"
      title="Open in Browser"
      url={articleUrl}
    />,
  ];
  if (!opensArticlesInRaycast()) {
    openActions.reverse();
  }

  return (
    <List.Item
      id={itemId}
      icon={icon}
      title={cleanTitle}
      detail={
        <List.Item.Detail
          isLoading={isLoadingDetail}
          markdown={detailMarkdown}
          metadata={
            <List.Item.Detail.Metadata>
              <MetadataSpacer />
              <HiddenRow />
              <List.Item.Detail.Metadata.Label
                title="Author"
                text={authorText}
              />
              <HiddenRow />
              <List.Item.Detail.Metadata.Label
                title="Published"
                text={publishedDate}
              />
              <HiddenRow />
              {extractedTags.length > 0 ? (
                <List.Item.Detail.Metadata.TagList title="Keywords">
                  {extractedTags.map((tag, tagIndex) => (
                    <List.Item.Detail.Metadata.TagList.Item
                      key={`${articleId ?? itemId}-tag-${tagIndex}`}
                      text={tag}
                    />
                  ))}
                </List.Item.Detail.Metadata.TagList>
              ) : (
                <List.Item.Detail.Metadata.Label
                  title="Keywords"
                  text={DEFAULT_METADATA_PLACEHOLDER}
                  icon={Icon.Tag}
                />
              )}
            </List.Item.Detail.Metadata>
          }
        />
      }
      actions={
        <ActionPanel>
          {openActions}
          <Action.CopyToClipboard
            title="Copy URL"
            content={articleUrl}
            shortcut={COPY_URL_SHORTCUT}
          />
          <Action.CopyToClipboard
            title="Copy Title"
            content={cleanTitle}
            shortcut={COPY_TITLE_SHORTCUT}
          />
          <Action
            title="Refresh"
            icon={Icon.RotateClockwise}
            onAction={onRefresh}
            shortcut={REFRESH_SHORTCUT}
          />
        </ActionPanel>
      }
    />
  );
}

export const ArticleListItem = memo(ArticleListItemComponent);
