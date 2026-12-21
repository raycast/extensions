import { escapeMarkdown, link } from "@chrismessina/raycast-markdown-kit";
import { useMemo, type ReactElement } from "react";
import { Action, ActionPanel, Detail, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { YcFailureDetail } from "../lib/empty-states";
import { modelKey, type Meta, type RecordModel, type RecordRef } from "../lib/model";
import { cachedProfile, cachedRecord, heldRecord, rememberRecords } from "../lib/record-cache";
import { modelFromItem } from "../lib/rich-models";
import { runTypedSearch, TYPED_SEARCH } from "../lib/typed-search";
import type { SearchItem, SearchResponse } from "../lib/types";
import { runYc } from "../lib/yc";

// Detail.Metadata and List.Item.Detail.Metadata share one declared type.
type MetadataComponents = typeof Detail.Metadata;

export function RecordMetadata({ M, metadata, url }: { M: MetadataComponents; metadata: Meta[]; url: string }) {
  return (
    <M>
      {metadata.map((m) =>
        m.type === "label" ? (
          <M.Label key={m.title} title={m.title} text={m.text} />
        ) : m.type === "link" ? (
          <M.Link key={m.title} title={m.title} text={m.text} target={m.url} />
        ) : (
          <M.TagList key={m.title} title={m.title}>
            {m.tags.map((t) => (
              <M.TagList.Item key={t.text} text={t.text} color={t.color} />
            ))}
          </M.TagList>
        ),
      )}
      {metadata.length > 0 ? <M.Separator /> : null}
      <M.Link title="Bookface" text="Open on Bookface" target={url} />
    </M>
  );
}

// More than this many related records collapse into a submenu.
const RELATED_INLINE_MAX = 6;

// "View Ryan Hoover", "View Product Hunt": push the related record inside
// Raycast. Partners ("View Gustaf") resolve through the YC staff search.
export function RelatedActions({
  related,
  partners = [],
}: {
  related: RecordRef[];
  partners?: string[];
}): ReactElement | null {
  if (related.length === 0 && partners.length === 0) return null;
  const actions = [
    ...partners.map((name) => (
      <Action.Push
        key={`partner-${name}`}
        title={`View ${name}`}
        icon={Icon.PersonCircle}
        target={<PartnerScreen name={name} />}
      />
    )),
    ...related.map((r) => (
      <Action.Push
        key={`${r.kind}-${r.id}`}
        title={`View ${r.name}`}
        icon={r.kind === "user" ? Icon.Person : Icon.Building}
        target={<RecordScreen recordRef={r} />}
      />
    )),
  ];
  if (actions.length <= RELATED_INLINE_MAX) return <ActionPanel.Section title="Related">{actions}</ActionPanel.Section>;
  const people = partners.length > 0 || related.every((r) => r.kind === "user");
  return (
    <ActionPanel.Section title="Related">
      <ActionPanel.Submenu title={people ? "View Person…" : "View Related…"} icon={Icon.TwoPeople}>
        {actions}
      </ActionPanel.Submenu>
    </ActionPanel.Section>
  );
}

export function CopyActions({ model }: { model: RecordModel }) {
  return (
    <>
      <Action.CopyToClipboard
        title="Copy URL"
        content={model.url}
        shortcut={{ modifiers: ["cmd", "shift"], key: "." }}
      />
      <Action.CopyToClipboard
        title="Copy Markdown Link"
        content={link(model.title, model.url, { for: "clipboard" })}
        shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
      />
      {model.copies.map((c) => (
        <Action.CopyToClipboard key={c.title} title={c.title} content={c.content} />
      ))}
    </>
  );
}

// `root`: the command returned this view directly (a deeplink), so Raycast
// already titles it and a navigationTitle would be redundant.
export function RecordDetail({ model, isLoading, root }: { model: RecordModel; isLoading?: boolean; root?: boolean }) {
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={root ? undefined : model.title}
      markdown={model.markdown}
      metadata={<RecordMetadata M={Detail.Metadata} metadata={model.metadata} url={model.url} />}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.OpenInBrowser title="Open on Bookface" url={model.url} />
          </ActionPanel.Section>
          <RelatedActions related={model.related} partners={model.partners} />
          <ActionPanel.Section>
            <CopyActions model={model} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

// A result row's own view: the fullest version of the record this session has
// downloaded, read when the view opens. No CLI call.
export function CachedRecordDetail({ model }: { model: RecordModel }) {
  return <RecordDetail model={heldRecord(model)} />;
}

function matches(item: SearchItem, ref: RecordRef): boolean {
  if (item.displayed_attributes.id !== ref.id) return false;
  return ref.kind === "user" ? item.type === "user" : item.type === "yc_company" || item.type === "non_yc_company";
}

// Open a person or company inside Raycast: from the session cache when it was
// already downloaded, otherwise by searching its name (yc has no fetch-by-id
// for the rich shape) and keeping the result whose type and id match.
// `fallback` is the row that led here (a YC staff row), shown on its own if
// the profile search misses; its facts reach the profile through the cache.
export function RecordScreen({
  recordRef,
  fallback,
  root,
}: {
  recordRef: RecordRef;
  fallback?: RecordModel;
  root?: boolean;
}) {
  // Before the cache read below, so the row's facts merge into the profile.
  useMemo(() => {
    if (fallback) rememberRecords([fallback], "typed");
  }, [fallback]);
  const cached = cachedProfile(recordRef);
  const { data, isLoading, revalidate } = usePromise(
    (name: string) => runYc<SearchResponse>(["search", "--json", "--", name]),
    [recordRef.name],
    { execute: !cached },
  );
  // Remembered here rather than in onData, which may run after this render.
  const item = useMemo(() => {
    if (!data?.ok) return undefined;
    const items = data.data.items ?? [];
    rememberRecords(items.map(modelFromItem), "rich");
    return items.find((i) => matches(i, recordRef));
  }, [data, recordRef.kind, recordRef.id]);

  if (cached) return <RecordDetail model={cached} root={root} />;
  if (!data) {
    return (
      <Detail
        isLoading={isLoading}
        navigationTitle={root ? undefined : recordRef.name}
        markdown={`# ${escapeMarkdown(recordRef.name)}`}
      />
    );
  }
  if (!data.ok) return <YcFailureDetail failure={data} onRetry={revalidate} root={root} />;
  if (item)
    return <RecordDetail model={cachedProfile(recordRef) ?? modelFromItem(item)} isLoading={isLoading} root={root} />;

  // A miss still shows what the session holds (a staff row), else the fallback.
  const held = cachedRecord(recordRef) ?? fallback;
  if (held) return <RecordDetail model={held} root={root} />;
  return (
    <Detail
      navigationTitle={root ? undefined : recordRef.name}
      markdown={`# ${escapeMarkdown(recordRef.name)}\n\nBookface search didn't return this ${recordRef.kind === "user" ? "person" : "company"}. Open it on Bookface instead.`}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open on Bookface" url={recordRef.url} />
        </ActionPanel>
      }
    />
  );
}

// A staff row opens the person's full profile, falling back to the row itself.
export function staffTarget(model: RecordModel, root = false): ReactElement {
  return model.ref ? (
    <RecordScreen recordRef={model.ref} fallback={model} root={root} />
  ) : (
    <RecordDetail model={model} root={root} />
  );
}

// A YC partner named only by first name ("Gustaf"), as companies and founders
// list them. Resolved through the staff search: one match opens the profile,
// several show a list to choose from.
export function PartnerScreen({ name, root }: { name: string; root?: boolean }) {
  const { data, isLoading, revalidate } = usePromise(
    async (q: string) => {
      const spec = TYPED_SEARCH.staff;
      if (!spec) throw new Error("Staff search is unavailable.");
      return runTypedSearch(spec, q, 0, 10);
    },
    [name],
    {
      onData: (result) => {
        if (result.ok) rememberRecords(result.data.models, "typed");
      },
    },
  );

  if (!data)
    return (
      <Detail isLoading={isLoading} navigationTitle={root ? undefined : name} markdown={`# ${escapeMarkdown(name)}`} />
    );
  if (!data.ok) return <YcFailureDetail failure={data} onRetry={revalidate} root={root} />;

  const models = data.data.models;
  if (models.length === 1) return staffTarget(models[0], root);
  if (models.length === 0) {
    return (
      <Detail
        navigationTitle={root ? undefined : name}
        markdown={`# ${escapeMarkdown(name)}\n\nThe YC staff search found no partner named "${escapeMarkdown(name)}".`}
        actions={
          <ActionPanel>
            <Action.OpenInBrowser title="Open YC Partners" url="https://www.ycombinator.com/people" />
          </ActionPanel>
        }
      />
    );
  }
  return (
    <List navigationTitle={root ? undefined : `Partners named ${name}`}>
      {models.map((m) => (
        <List.Item
          key={modelKey(m)}
          icon={m.icon}
          title={m.title}
          subtitle={m.subtitle}
          actions={
            <ActionPanel>
              <Action.Push title={m.viewTitle} icon={Icon.Eye} target={staffTarget(m)} />
              <Action.OpenInBrowser title="Open on Bookface" url={m.url} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
