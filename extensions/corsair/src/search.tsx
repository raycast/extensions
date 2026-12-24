import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  Toast,
  open,
  showToast,
} from "@raycast/api";
import { useCachedPromise, useCachedState, withAccessToken } from "@raycast/utils";
import { useState } from "react";

import { CorsairSection } from "./components/actions";
import { ConnectAppAction } from "./components/app-actions";
import { RecordDetail } from "./components/RecordDetail";
import { appIcon, appName } from "./lib/apps";
import { listApps, openRecord, search, type SearchHit, type SearchReply } from "./lib/corsair";
import { escapeMarkdown, fullDate, personName, relativeTime, showError, toDate } from "./lib/format";
import { corsairAuth } from "./lib/oauth";
import { shortcut } from "./lib/shortcuts";
import { ErrorEmptyView } from "./components/ErrorView";

const ALL = "all";

// Raycast keeps results between versions of the extension. Raise this when SearchReply changes shape, or the first
// search after an update reads results saved in the old one.
const RESULTS_SHAPE = 2;

/** "Hackernews item" reads as "Hacker News item": the reply names the app by its id. */
function kindOf(hit: SearchHit) {
  const app = hit.app;
  const raw = app.charAt(0).toUpperCase() + app.slice(1);
  return hit.what?.startsWith(raw) ? `${appName(app)}${hit.what.slice(raw.length)}` : hit.what;
}

/** Slack and Markdown wrap whole titles in *bold* or _italic_ markers; Raycast shows them literally. */
export function cleanTitle(title: string | undefined) {
  const t = (title ?? "").trim();
  const m = t.match(/^([*_~]{1,2})(.+?)\1$/s);
  return (m ? m[2] : t).trim() || "Untitled";
}

/** Apps whose records Corsair has no web link for: Enter opens the full record instead. */
const LINKLESS = new Set(["slack"]);

/** A result carries no link, so its record is read for one. */
async function withLink(id: string, app: string, use: (url: string) => Promise<void>, done: string) {
  const toast = await showToast({ style: Toast.Style.Animated, title: `Getting the ${appName(app)} link` });
  try {
    const url = (await openRecord(id))?.url;
    if (!url) {
      toast.style = Toast.Style.Failure;
      toast.title = `${appName(app)} gives no link for this`;
      toast.message = "Show Full Record has its text.";
      return;
    }
    await use(url);
    toast.style = Toast.Style.Success;
    toast.title = done;
  } catch (err) {
    toast.hide();
    await showError(err, "Couldn't get the link");
  }
}

const openInApp = (id: string, app: string) => withLink(id, app, (url) => open(url), `Opened in ${appName(app)}`);
const copyLink = (id: string, app: string) => withLink(id, app, (url) => Clipboard.copy(url), "Copied link");

function hitWhen(hit: SearchHit) {
  return hit.thread?.latest?.at ?? hit.when?.at;
}

function hitSubtitle(hit: SearchHit) {
  return personName(hit.thread?.latest?.who ?? hit.who?.from) ?? kindOf(hit);
}

function hitMarkdown(hit: SearchHit) {
  return `### ${escapeMarkdown(cleanTitle(hit.title))}\n\n${escapeMarkdown(hit.text)}`;
}

function HitDetail({ hit }: { hit: SearchHit }) {
  const app = hit.app;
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
          {hit.where && <List.Item.Detail.Metadata.Label title="In" text={hit.where} />}
          {hit.state && <List.Item.Detail.Metadata.Label title="State" text={hit.state} />}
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
          {hit.possible && (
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
  const { app, id } = hit;
  const title = cleanTitle(hit.title);
  const when = hitWhen(hit);
  const count = hit.thread?.count ?? 0;
  const openAction = <Action title={`Open in ${appName(app)}`} icon={Icon.Globe} onAction={() => openInApp(id, app)} />;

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
              ...(hit.possible ? [{ tag: { value: "Possible", color: Color.Orange } }] : []),
              { text: relativeTime(when), tooltip: fullDate(when) },
            ]
      }
      detail={<HitDetail hit={hit} />}
      actions={
        <ActionPanel>
          {LINKLESS.has(app) ? null : openAction}
          <Action.Push title="Show Full Record" icon={Icon.Eye} target={<RecordDetail id={id} title={title} />} />
          <Action
            title={showingDetail ? "Hide Details" : "Show Details"}
            icon={Icon.Sidebar}
            shortcut={shortcut(["cmd"], "d")}
            onAction={toggleDetail}
          />
          <ActionPanel.Section>
            {LINKLESS.has(app) ? null : (
              <Action
                title="Copy Link"
                icon={Icon.Link}
                shortcut={Keyboard.Shortcut.Common.Copy}
                onAction={() => copyLink(id, app)}
              />
            )}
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
  return (reply?.failed ?? []).filter((f) => /reconnect needed/i.test(f.reason) && signedIn.has(f.app));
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
    // The shape is there only for the cache key.
    (...[q, a]: [q: string, a: string, shape: number]) => search({ query: q, apps: a === ALL ? undefined : [a] }),
    [query, app, RESULTS_SHAPE],
    { keepPreviousData: true, failureToastOptions: { title: "Search failed" } },
  );

  const hits = data?.hits ?? [];
  const strong = hits.filter((h) => !h.possible);
  const possible = hits.filter((h) => h.possible);
  const nearMisses = hits.length === 0 ? (data?.nearMisses ?? []) : [];
  const reconnect = needsReconnect(data, signedIn);
  const isRecent = !query.trim();
  const toggleDetail = () => setShowingDetail((v) => !v);
  const row = (hit: SearchHit) => (
    <HitItem key={hit.id} hit={hit} showingDetail={showingDetail} toggleDetail={toggleDetail} revalidate={revalidate} />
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
                  markdown={`### Reconnect ${appName(f.app)}\n\n${appName(f.app)} stopped accepting Corsair's sign-in, so results from it may be out of date.\n\nPress Enter to get a sign-in link. Come back and refresh when you're done.`}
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
