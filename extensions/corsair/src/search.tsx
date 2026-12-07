import { Action, ActionPanel, Color, Icon, Keyboard, LaunchProps, List } from "@raycast/api";
import { useCachedPromise, useCachedState, withAccessToken } from "@raycast/utils";
import { useState } from "react";

import { CorsairSection } from "./components/actions";
import { ConnectAppAction } from "./components/app-actions";
import { AddItemAction } from "./components/item-actions";
import { RecordDetail } from "./components/RecordDetail";
import { appIcon, appName } from "./lib/apps";
import { listApps, search, type SearchHit, type SearchReply } from "./lib/corsair";
import { escapeMarkdown, fullDate, personName, relativeTime, toDate } from "./lib/format";
import { corsairAuth } from "./lib/oauth";
import { shortcut } from "./lib/shortcuts";
import { ErrorEmptyView } from "./components/ErrorView";

const ALL = "all";

function hitId(hit: SearchHit) {
  return hit.open?.id ?? `${hit.pointer.plugin}:${hit.pointer.entityType}:${hit.pointer.entityId}`;
}

/** "Hackernews item" reads as "Hacker News item": the reply names the app by its id. */
function kindOf(hit: SearchHit) {
  const app = hit.pointer.plugin;
  const raw = app.charAt(0).toUpperCase() + app.slice(1);
  return hit.what?.startsWith(raw) ? `${appName(app)}${hit.what.slice(raw.length)}` : hit.what;
}

/** Slack and Markdown wrap whole titles in *bold* or _italic_ markers; Raycast shows them literally. */
export function cleanTitle(title: string | undefined) {
  const t = (title ?? "").trim();
  const m = t.match(/^([*_~]{1,2})(.+?)\1$/s);
  return (m ? m[2] : t).trim() || "Untitled";
}

function hitWhen(hit: SearchHit) {
  return hit.thread?.latest?.at ?? hit.when?.at ?? hit.occurredAt;
}

function hitSubtitle(hit: SearchHit) {
  return personName(hit.thread?.latest?.who ?? hit.who?.from) ?? kindOf(hit);
}

function hitMarkdown(hit: SearchHit) {
  const text = hit.excerpt?.text || hit.summary || "";
  return `### ${escapeMarkdown(cleanTitle(hit.title))}\n\n${escapeMarkdown(text === hit.title ? cleanTitle(text) : text)}`;
}

function HitDetail({ hit }: { hit: SearchHit }) {
  const app = hit.pointer.plugin;
  const to = hit.who?.to?.map((t) => personName(t)).join(", ");
  return (
    <List.Item.Detail
      markdown={hitMarkdown(hit)}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="App" text={appName(app)} icon={appIcon(app)} />
          {hit.what && <List.Item.Detail.Metadata.Label title="Kind" text={kindOf(hit)} />}
          {hit.who?.from && <List.Item.Detail.Metadata.Label title="From" text={personName(hit.who.from)} />}
          {to && <List.Item.Detail.Metadata.Label title="To" text={to} />}
          {hit.account?.email && (
            <List.Item.Detail.Metadata.Label
              title="Account"
              text={hit.account.name ? `${hit.account.name} (${hit.account.email})` : hit.account.email}
            />
          )}
          {fullDate(hitWhen(hit)) && <List.Item.Detail.Metadata.Label title="Date" text={fullDate(hitWhen(hit))} />}
          {hit.thread?.count && hit.thread.count > 1 ? (
            <List.Item.Detail.Metadata.Label title="Thread" text={`${hit.thread.count} messages`} />
          ) : null}
          {hit.why?.strength === "possible" && (
            <List.Item.Detail.Metadata.TagList title="Match">
              <List.Item.Detail.Metadata.TagList.Item text="Possible" color={Color.Orange} />
            </List.Item.Detail.Metadata.TagList>
          )}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

function HitItem({
  hit,
  showingDetail,
  toggleDetail,
  revalidate,
}: {
  hit: SearchHit;
  showingDetail: boolean;
  toggleDetail: () => void;
  revalidate: () => void;
}) {
  const app = hit.pointer.plugin;
  const id = hitId(hit);
  const title = cleanTitle(hit.title);
  const url = hit.open?.url;
  const when = hitWhen(hit);
  const count = hit.thread?.count ?? 0;
  const open = (
    <Action.Push title="Show Full Record" icon={Icon.Eye} target={<RecordDetail id={id} title={title} url={url} />} />
  );
  const openInApp = url ? <Action.OpenInBrowser title={`Open in ${appName(app)}`} url={url} /> : null;

  return (
    <List.Item
      id={id}
      icon={{ value: appIcon(app), tooltip: appName(app) }}
      title={title}
      subtitle={showingDetail ? undefined : hitSubtitle(hit)}
      keywords={[appName(app), hit.what ?? ""]}
      accessories={
        showingDetail
          ? [{ date: toDate(when) }]
          : [
              ...(count > 1
                ? [{ icon: Icon.SpeechBubble, text: String(count), tooltip: `${count} in this thread` }]
                : []),
              ...(hit.why?.strength === "possible" ? [{ tag: { value: "Possible", color: Color.Orange } }] : []),
              { text: relativeTime(when), tooltip: fullDate(when) },
            ]
      }
      detail={<HitDetail hit={hit} />}
      actions={
        <ActionPanel>
          {openInApp ?? open}
          {openInApp ? open : null}
          <Action
            title={showingDetail ? "Hide Details" : "Show Details"}
            icon={Icon.Sidebar}
            shortcut={shortcut(["cmd"], "d")}
            onAction={toggleDetail}
          />
          <AddItemAction title={title} recordId={id} />
          <ActionPanel.Section>
            {url && <Action.CopyToClipboard title="Copy Link" content={url} shortcut={Keyboard.Shortcut.Common.Copy} />}
            <Action.CopyToClipboard title="Copy Title" content={title} shortcut={Keyboard.Shortcut.Common.CopyName} />
            <Action.CopyToClipboard title="Copy Record ID" content={id} />
          </ActionPanel.Section>
          <CorsairSection onRefresh={revalidate} />
        </ActionPanel>
      }
    />
  );
}

/**
 * Signed-in apps whose last read failed for a reason the person can fix, like an expired sign-in.
 */
function needsReconnect(reply: SearchReply | undefined, signedIn: Set<string>) {
  const failed = reply?.live_failed?.filter((f) => f.code === "auth_required" && signedIn.has(f.app)) ?? [];
  return [...new Map(failed.map((f) => [f.app, f])).values()];
}

/** Corsair's own sentence out of a provider failure like `run-tool 409: {"message": "..."}`. */
function readableReason(reason: string) {
  const json = reason.match(/\{.*\}/s)?.[0];
  if (json) {
    try {
      const message = (JSON.parse(json) as { message?: unknown }).message;
      if (typeof message === "string" && message) return message;
    } catch {
      // Not JSON after all: fall through to the plain text.
    }
  }
  return reason.replace(/^run-tool \d+:\s*/, "");
}

function SearchCorsair(props: LaunchProps) {
  const [query, setQuery] = useState(props.fallbackText ?? "");
  const [app, setApp] = useCachedState<string>("search-app", ALL);
  const [showingDetail, setShowingDetail] = useCachedState("search-detail", true);

  const { data: apps } = useCachedPromise(listApps, [], { keepPreviousData: true });
  const connected = (apps?.integrations ?? [])
    .filter((i) => i.connected)
    .sort((a, b) => appName(a.id).localeCompare(appName(b.id)));
  // Only an app that is signed in can be reconnected; one this link never connected isn't the person's to fix here.
  const signedIn = new Set((apps?.integrations ?? []).filter((i) => i.connected).map((i) => i.id));

  const { data, isLoading, error, revalidate } = useCachedPromise(
    (q: string, a: string) => search({ query: q, apps: a === ALL ? undefined : [a] }),
    [query, app],
    { keepPreviousData: true, failureToastOptions: { title: "Search failed" } },
  );

  const hits = data?.hits ?? [];
  const strong = hits.filter((h) => h.why?.strength !== "possible");
  const possible = hits.filter((h) => h.why?.strength === "possible");
  const nearMisses = hits.length === 0 ? (data?.near_misses ?? []) : [];
  const reconnect = needsReconnect(data, signedIn);
  const isRecent = !query.trim();
  const toggleDetail = () => setShowingDetail((v) => !v);
  const row = (hit: SearchHit) => (
    <HitItem
      key={hitId(hit)}
      hit={hit}
      showingDetail={showingDetail}
      toggleDetail={toggleDetail}
      revalidate={revalidate}
    />
  );

  return (
    <List
      isLoading={isLoading}
      throttle
      isShowingDetail={showingDetail && hits.length + nearMisses.length > 0}
      searchBarPlaceholder="Ask anything: unread today, what did Sam send, ENG-25…"
      searchText={query}
      onSearchTextChange={setQuery}
      searchBarAccessory={
        <List.Dropdown tooltip="App" value={app} onChange={setApp} storeValue>
          <List.Dropdown.Item title="All Apps" value={ALL} icon={Icon.AppWindowGrid2x2} />
          <List.Dropdown.Section title="Connected">
            {connected.map((i) => (
              <List.Dropdown.Item key={i.id} title={appName(i.id, i.name)} value={i.id} icon={appIcon(i.id)} />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {error && !data && <ErrorEmptyView error={error} onRetry={revalidate} />}
      {!error && !isLoading && hits.length === 0 && nearMisses.length === 0 && (
        <List.EmptyView
          icon={isRecent ? Icon.Tray : Icon.MagnifyingGlass}
          title={isRecent ? "Nothing new yet" : "Nothing matched"}
          description={
            isRecent
              ? "Connect apps in Manage Apps, and their email, chat, issues and docs show up here."
              : "Try the words the record would use, a name, or an id like ENG-25."
          }
          actions={
            <ActionPanel>
              <CorsairSection onRefresh={revalidate} />
            </ActionPanel>
          }
        />
      )}
      {reconnect.length > 0 && (
        <List.Section title="Needs You">
          {reconnect.map((f) => (
            <List.Item
              key={f.app}
              icon={appIcon(f.app)}
              title={`Reconnect ${appName(f.app)}`}
              subtitle={showingDetail ? undefined : "Corsair can't read it until you sign in again"}
              accessories={[{ icon: { source: Icon.Warning, tintColor: Color.Orange } }]}
              detail={
                <List.Item.Detail
                  markdown={`### Reconnect ${appName(f.app)}\n\nCorsair couldn't read ${appName(f.app)} just now, so results from it may be out of date.\n\n> ${escapeMarkdown(readableReason(f.reason))}\n\nPress Enter to get a sign-in link. Come back and refresh when you're done.`}
                />
              }
              actions={
                <ActionPanel>
                  <ConnectAppAction id={f.app} title={`Reconnect ${appName(f.app)}`} onDone={revalidate} />
                  <CorsairSection onRefresh={revalidate} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
      <List.Section
        title={isRecent ? "Recent" : "Results"}
        subtitle={strong.length ? String(strong.length) : undefined}
      >
        {strong.map(row)}
      </List.Section>
      <List.Section title="Possible Matches" subtitle={possible.length ? String(possible.length) : undefined}>
        {possible.map(row)}
      </List.Section>
      <List.Section title="Nothing Matched Exactly. Closest Records">{nearMisses.map(row)}</List.Section>
    </List>
  );
}

export default withAccessToken(corsairAuth)(SearchCorsair);
