import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { recordMarkdown, shortId } from "../lib/format";
import { ApiRecord } from "../types";

/**
 * Generic read-only detail for an open API record (webhook / OAuth app). Fetches
 * the single record via the supplied getter and renders every raw field honestly
 * (item shapes are unverified on the dev tailnet — NFR-3, no guessed semantics).
 */
export function RecordDetail({
  title,
  id,
  fallback,
  fetcher,
  adminUrl,
}: {
  title: string;
  id: string;
  fallback: ApiRecord;
  fetcher: (id: string) => Promise<ApiRecord | undefined>;
  adminUrl: string;
}) {
  const { data, isLoading, error } = usePromise(() => fetcher(id), []);
  if (error) return <Detail markdown={`## ${title} error\n\n\`${String(error)}\``} />;
  const rec = data ?? fallback;
  const heading = `${title} ${shortId(id)}`;
  return (
    <Detail
      markdown={isLoading && !data ? `# ${heading}\n\nLoading…` : recordMarkdown(heading, rec)}
      actions={
        <ActionPanel>
          {rec.id && <Action.CopyToClipboard title="Copy ID" content={String(rec.id)} icon={Icon.Clipboard} />}
          <Action.OpenInBrowser title="Open in Admin Console" url={adminUrl} icon={Icon.Globe} />
        </ActionPanel>
      }
    />
  );
}
