import { Action, ActionPanel, Detail } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { fetchArticlePage } from "../api/client";
import { Article } from "../api/type";
import { UNTITLED_ARTICLE } from "../constants";
import { COPY_TITLE_SHORTCUT, COPY_URL_SHORTCUT } from "../shortcuts";
import {
  cleanDescription,
  DEFAULT_METADATA_PLACEHOLDER,
  formatAuthors,
  getArticleImageUrl,
  getArticleUrl,
  resolvePublishedDate,
  stripHtml,
} from "../utils/article";
import { buildReaderMarkdown, parseArticlePage } from "../utils/articlePage";
import { getShortErrorMessage } from "../utils/errors";

/**
 * One article, read from its page on publico.pt as a signed-out visitor sees
 * it. `usePromise` rather than `useCachedPromise`, so the text is never saved.
 */
export function ReadArticle({ article }: { article: Article }) {
  const url = getArticleUrl(article);
  const { data, error, isLoading } = usePromise(
    async (pageUrl: string) =>
      parseArticlePage(await fetchArticlePage(pageUrl)),
    [url],
    // The screen itself says what went wrong.
    { onError: () => {} },
  );

  const title =
    (article.titulo ? stripHtml(article.titulo) : "") || UNTITLED_ARTICLE;
  const byline = [formatAuthors(article.autores), resolvePublishedDate(article)]
    .filter((part) => part !== DEFAULT_METADATA_PLACEHOLDER)
    .join(" · ");

  return (
    <Detail
      navigationTitle={title}
      isLoading={isLoading}
      markdown={buildReaderMarkdown({
        title,
        byline,
        photoUrl: getArticleImageUrl(article),
        summary: stripHtml(cleanDescription(article.descricao)),
        url,
        page: data,
        errorMessage: getShortErrorMessage(error),
      })}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open in Browser" url={url} />
          <Action.CopyToClipboard
            title="Copy URL"
            content={url}
            shortcut={COPY_URL_SHORTCUT}
          />
          <Action.CopyToClipboard
            title="Copy Title"
            content={title}
            shortcut={COPY_TITLE_SHORTCUT}
          />
        </ActionPanel>
      }
    />
  );
}
