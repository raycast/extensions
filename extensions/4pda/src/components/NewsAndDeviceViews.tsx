import { useRef, useState } from "react";
import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { fourPda } from "../lib/client";
import { getErrorDescription } from "../lib/errors";
import {
  buildKeyValueTable,
  escapeMarkdownLinkLabel,
  escapeMarkdownText,
  formatCount,
  formatDisplayDate,
  modShortcut,
  sanitizeMarkdownForRaycast,
} from "../lib/markdown";
import { SITE_ORIGIN } from "../lib/urls";
import { ExtensionActionSection } from "./CommonActions";

interface NewsArticleViewProps {
  articleUrl: string;
  initialTitle?: string;
}

/** Pushed detail reader for a 4PDA tech news article with optional comments section. */
export function NewsArticleView({ articleUrl, initialTitle }: NewsArticleViewProps) {
  const abortable = useRef<AbortController | undefined>(undefined);
  const [showComments, setShowComments] = useState(true);

  const { data, error, isLoading, revalidate } = usePromise(
    async (url: string, includeComments: boolean) => {
      const article = await fourPda.getNewsArticle({
        article: url,
        includeComments,
        maxComments: 25,
        signal: abortable.current?.signal,
      });
      return { key: `${url}|${includeComments}`, article };
    },
    [articleUrl, showComments],
    {
      abortable,
      failureToastOptions: {
        title: "Failed to Load Article",
      },
    },
  );

  const currentKey = `${articleUrl}|${showComments}`;
  const article = data?.key === currentKey ? data.article : undefined;
  const title = article?.title || initialTitle || "4PDA Article";
  const resolvedUrl = article?.url || articleUrl;

  let markdown: string;
  if (error && !article) {
    const info = getErrorDescription(error);
    markdown = `# ${escapeMarkdownText(info.title)}\n\n${escapeMarkdownText(info.message)}`;
  } else if (!article) {
    markdown = `# ${escapeMarkdownText(title)}\n\n_Loading article from 4pda.to..._`;
  } else {
    const blocks: string[] = [`# ${escapeMarkdownText(article.title)}`];
    if (article.cover_image) {
      blocks.push(`![${escapeMarkdownLinkLabel(article.title)}](${article.cover_image})`);
    }
    if (article.lead) {
      blocks.push(`> ${sanitizeMarkdownForRaycast(article.lead)}`);
    }
    if (article.text) {
      blocks.push(sanitizeMarkdownForRaycast(article.text));
    }
    if (showComments && article.comments && article.comments.length > 0) {
      blocks.push("---", `## Top Comments (${article.comments.length})`);
      article.comments.forEach((c, idx) => {
        const prefix = c.depth > 0 ? "↳ ".repeat(Math.min(c.depth, 3)) : "";
        const karmaLabel = c.likes !== undefined ? ` · Karma ${c.likes >= 0 ? `+${c.likes}` : c.likes}` : "";
        const dateLabel = c.date ? ` · ${formatDisplayDate(c.date)}` : "";
        const heading = `### ${idx + 1}. ${prefix}${escapeMarkdownText(c.author)}${dateLabel}${karmaLabel}`;
        const body = c.deleted ? "_Comment deleted_" : sanitizeMarkdownForRaycast(c.text);
        blocks.push(`${heading}\n\n${body}`);
      });
    }
    markdown = blocks.join("\n\n");
  }

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={title}
      markdown={markdown}
      metadata={
        article ? (
          <Detail.Metadata>
            {article.author && <Detail.Metadata.Label title="Author" text={article.author} />}
            {article.published_at && (
              <Detail.Metadata.Label title="Published" text={formatDisplayDate(article.published_at)} />
            )}
            {article.comments_count !== undefined && (
              <Detail.Metadata.Label title="Comments" text={formatCount(article.comments_count)} />
            )}
            {article.source &&
              (article.source_url ? (
                <Detail.Metadata.Link title="Source" target={article.source_url} text={article.source} />
              ) : (
                <Detail.Metadata.Label title="Source" text={article.source} />
              ))}
            {article.tags && article.tags.length > 0 && (
              <Detail.Metadata.TagList title="Tags">
                {article.tags.slice(0, 8).map((tag) => (
                  <Detail.Metadata.TagList.Item key={tag} text={tag} />
                ))}
              </Detail.Metadata.TagList>
            )}
            <Detail.Metadata.Separator />
            <Detail.Metadata.Link title="4PDA Article" target={resolvedUrl} text="Open on 4pda.to" />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section title="Article">
            <Action.OpenInBrowser title="Open Article in Browser" url={resolvedUrl} />
            <Action.CopyToClipboard
              title="Copy Article URL"
              content={resolvedUrl}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            {article && (
              <Action.CopyToClipboard
                title="Copy Article Markdown"
                content={markdown}
                shortcut={modShortcut(["shift"], "b")}
              />
            )}
            <Action
              title={showComments ? "Hide Comments" : "Show Comments"}
              icon={Icon.Bubble}
              shortcut={modShortcut(["shift"], "m")}
              onAction={() => setShowComments((prev) => !prev)}
            />
          </ActionPanel.Section>
          <ExtensionActionSection onRefresh={revalidate} webUrl={resolvedUrl} />
        </ActionPanel>
      }
    />
  );
}

interface DevDbDeviceViewProps {
  slug: string;
  initialTitle?: string;
}

/** Pushed detail reader displaying full 4PDA DevDB specifications grouped into GFM tables. */
export function DevDbDeviceView({ slug, initialTitle }: DevDbDeviceViewProps) {
  const abortable = useRef<AbortController | undefined>(undefined);

  const { data, error, isLoading, revalidate } = usePromise(
    async (deviceSlug: string) => {
      const device = await fourPda.getDevDbDevice(deviceSlug, abortable.current?.signal);
      return { key: deviceSlug, device };
    },
    [slug],
    {
      abortable,
      failureToastOptions: {
        title: "Failed to Load Device Specifications",
      },
    },
  );

  const device = data?.key === slug ? data.device : undefined;
  const title = device?.title || initialTitle || slug;
  const resolvedUrl = device?.url || `${SITE_ORIGIN}/devdb/${slug}`;

  let markdown: string;
  if (error && !device) {
    const info = getErrorDescription(error);
    markdown = `# ${escapeMarkdownText(info.title)}\n\n${escapeMarkdownText(info.message)}`;
  } else if (!device) {
    markdown = `# ${escapeMarkdownText(title)}\n\n_Loading DevDB specifications from 4pda.to..._`;
  } else {
    const blocks: string[] = [`# ${escapeMarkdownText(device.title)}`];
    if (device.photo) {
      blocks.push(`![${escapeMarkdownLinkLabel(device.title)}](${device.photo})`);
    }

    const grouped = new Map<string, Array<[string, string]>>();
    for (const row of device.specs) {
      const sec = row.section?.trim() || "General";
      const list = grouped.get(sec) ?? [];
      list.push([row.key, sanitizeMarkdownForRaycast(row.value)]);
      grouped.set(sec, list);
    }

    if (grouped.size === 0) {
      blocks.push("_No specification rows were found on this DevDB page._");
    } else {
      for (const [sectionName, rows] of grouped.entries()) {
        blocks.push(`## ${escapeMarkdownText(sectionName)}`, buildKeyValueTable(rows, "Specification", "Value"));
      }
    }

    markdown = blocks.join("\n\n");
  }

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={title}
      markdown={markdown}
      metadata={
        device ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Device" text={device.title} />
            <Detail.Metadata.Label title="DevDB Slug" text={device.slug} />
            <Detail.Metadata.Label title="Spec Entries" text={formatCount(device.specs.length)} />
            <Detail.Metadata.Separator />
            <Detail.Metadata.Link title="4PDA DevDB" target={resolvedUrl} text="Open on 4pda.to" />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section title="Device">
            <Action.OpenInBrowser title="Open Device on 4PDA" url={resolvedUrl} />
            <Action.CopyToClipboard
              title="Copy Device URL"
              content={resolvedUrl}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            {device && (
              <Action.CopyToClipboard
                title="Copy Specs Markdown"
                content={markdown}
                shortcut={modShortcut(["shift"], "b")}
              />
            )}
          </ActionPanel.Section>
          <ExtensionActionSection onRefresh={revalidate} webUrl={resolvedUrl} />
        </ActionPanel>
      }
    />
  );
}
