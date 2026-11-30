import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";

import { appIcon, appName } from "../lib/apps";
import { openRecord, type FullRecord } from "../lib/corsair";
import { fullDate } from "../lib/format";
import { CorsairSection } from "./actions";
import { errorMarkdown } from "./ErrorView";
import { AddItemAction } from "./item-actions";
import { shortcut } from "../lib/shortcuts";

const MAX_FIELD = 300;

function fieldText(value: unknown): string | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > MAX_FIELD ? `${text.slice(0, MAX_FIELD)}…` : text;
}

function markdownOf(record: FullRecord | undefined, fallbackTitle: string) {
  if (!record) return `# ${fallbackTitle}`;
  const body = (record.text ?? "").replace(/\r\n/g, "\n").trim();
  const pages = record.pages && record.pages > 1 ? `\n\n---\n\nPage ${record.page ?? 1} of ${record.pages}` : "";
  return `# ${record.title || fallbackTitle}\n\n${body || "_No text in this record._"}${pages}`;
}

/** One record opened in full: what search found, read through Corsair. */
export function RecordDetail({ id, title, url }: { id: string; title: string; url?: string }) {
  const [page, setPage] = useState(1);
  const {
    data: record,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(openRecord, [id, page], {
    keepPreviousData: true,
    failureToastOptions: { title: "Couldn't open the record" },
  });
  const link = record?.url ?? url;
  const fields = Object.entries(record?.fields ?? {})
    .map(([key, value]) => [key, fieldText(value)] as const)
    .filter((entry): entry is readonly [string, string] => Boolean(entry[1]));

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={appName(record?.app)}
      markdown={error && !record ? errorMarkdown(error) : markdownOf(record, title)}
      metadata={
        record && (
          <Detail.Metadata>
            <Detail.Metadata.Label title="App" text={appName(record.app)} icon={appIcon(record.app)} />
            {record.type && <Detail.Metadata.Label title="Kind" text={record.type} />}
            {fullDate(record.occurredAt) && <Detail.Metadata.Label title="Date" text={fullDate(record.occurredAt)} />}
            {fields.length > 0 && <Detail.Metadata.Separator />}
            {fields.map(([key, value]) => (
              <Detail.Metadata.Label key={key} title={key} text={value} />
            ))}
            {link && (
              <>
                <Detail.Metadata.Separator />
                <Detail.Metadata.Link title="Link" text={`Open in ${appName(record.app)}`} target={link} />
              </>
            )}
          </Detail.Metadata>
        )
      }
      actions={
        <ActionPanel>
          {link && <Action.OpenInBrowser title={`Open in ${appName(record?.app)}`} url={link} />}
          {record?.pages && page < record.pages ? (
            <Action
              title="Next Page"
              icon={Icon.ArrowDown}
              shortcut={shortcut(["cmd"], "arrowDown")}
              onAction={() => setPage((p) => p + 1)}
            />
          ) : null}
          {page > 1 && (
            <Action
              title="Previous Page"
              icon={Icon.ArrowUp}
              shortcut={shortcut(["cmd"], "arrowUp")}
              onAction={() => setPage((p) => p - 1)}
            />
          )}
          <AddItemAction title={record?.title || title} recordId={id} />
          <ActionPanel.Section>
            {record?.text && (
              <Action.CopyToClipboard
                title="Copy Text"
                content={record.text}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            )}
            {link && <Action.CopyToClipboard title="Copy Link" content={link} />}
            <Action.CopyToClipboard title="Copy Record ID" content={id} />
          </ActionPanel.Section>
          <CorsairSection onRefresh={revalidate} />
        </ActionPanel>
      }
    />
  );
}
