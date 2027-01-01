import { Action, ActionPanel, Detail, Icon, List, Keyboard, useNavigation } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { client, connect, SignInError } from "./auth";
import { Entry, formatWhen, hasHistoryLimit, Kind, literal, lookup, parseDetail, parseResults } from "./data";
import { samples } from "./samples";
import { call, HistoryLimitError } from "./service";

const setup = "https://www.thine.com/mcp";
async function tryConnect() {
  try {
    await connect();
    return true;
  } catch (error) {
    await showFailureToast(error, { title: "Thine didn't connect" });
    return false;
  }
}
function SetupAction() {
  return <Action.OpenInBrowser title="Open Thine Setup Guide" icon={Icon.Book} url={setup} />;
}
function ReadEntry({ item, demo }: { item: Entry; demo: boolean }) {
  const abortable = useRef<AbortController>(null);
  const { data, error, isLoading, revalidate } = usePromise(
    async (id: string) =>
      parseDetail(await call({ name: "fetch", arguments: { id } }, abortable.current!.signal)) ||
      item.excerpt ||
      "No text available.",
    [item.id],
    // The view shows the error itself.
    { abortable, execute: !demo, onError: () => undefined },
  );
  const signedOut = error instanceof SignInError;
  const body = demo ? item.excerpt : data;
  const display = signedOut
    ? "Your Thine sign-in has expired. Connect Thine again to read this result."
    : error instanceof HistoryLimitError
      ? "This result is outside the last 7 days. Go back and refresh your search."
      : error
        ? "Could not open this result. Go back and refresh your search or try again."
        : (body ?? "");
  async function reconnect() {
    if (await tryConnect()) revalidate();
  }
  return (
    <Detail
      navigationTitle={demo ? "Sample • Thine" : "Thine"}
      isLoading={isLoading}
      markdown={"# " + literal(item.title) + "\n\n" + literal(formatWhen(item.when)) + "\n\n" + literal(display)}
      actions={
        <ActionPanel>
          {signedOut ? (
            <Action title="Connect Thine" icon={Icon.Link} onAction={reconnect} />
          ) : error ? (
            <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
          ) : body ? (
            <Action.CopyToClipboard title="Copy Text" icon={Icon.Clipboard} concealed content={body} />
          ) : null}
          <SetupAction />
        </ActionPanel>
      }
    />
  );
}

function Browse({ demo, onDisconnect }: { demo: boolean; onDisconnect?: () => void }) {
  const [kind, setKind] = useState<Kind>("summary");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(20);
  const { pop } = useNavigation();
  const abortable = useRef<AbortController>(null);
  const { data, error, isLoading, revalidate } = usePromise(
    async (kind: Kind, query: string, limit: number) => {
      if (demo) return { kind, query, items: samples(kind, query), limited: false };
      const result = await call(lookup(kind, query, limit), abortable.current!.signal);
      return { kind, query, items: parseResults(result, kind, !!query.trim()), limited: hasHistoryLimit(result) };
    },
    [kind, query, limit],
    {
      abortable,
      onError: (e) => {
        if (e instanceof SignInError) onDisconnect?.();
      },
    },
  );
  // Results from the previous source or search stay in `data` until the new ones arrive.
  const outdated = !!data && (data.kind !== kind || data.query !== query);
  const items = data && !outdated && !error ? data.items : [];
  const loading = isLoading || (outdated && !error);
  const limited = !outdated && !error && data?.limited;
  const message = error ? "Check your connection or reconnect Thine in Raycast preferences." : "";
  const refresh = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      onAction={revalidate}
      shortcut={Keyboard.Shortcut.Common.Refresh}
    />
  );
  const footer = demo ? <Action title="Back to Sign in" icon={Icon.ArrowLeft} onAction={pop} /> : <SetupAction />;
  const subject = kind === "note" ? "Meeting Notes" : "Conversations";
  return (
    <List
      navigationTitle={demo ? "Thine • Sample Data" : undefined}
      filtering={false}
      isLoading={loading}
      throttle={!demo}
      searchBarPlaceholder={kind === "note" ? "Search meeting notes by topic…" : "Search conversation summaries…"}
      onSearchTextChange={(q) => {
        setQuery(q);
        setLimit(20);
      }}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Source"
          value={kind}
          onChange={(k) => {
            setKind(k as Kind);
            setLimit(20);
          }}
        >
          <List.Dropdown.Item title="Conversations" value="summary" icon={Icon.SpeechBubble} />
          <List.Dropdown.Item title="Meeting Notes" value="note" icon={Icon.Document} />
        </List.Dropdown>
      }
    >
      {!items.length && !loading ? (
        <List.EmptyView
          icon={message ? Icon.ExclamationMark : Icon.MagnifyingGlass}
          title={
            message
              ? "Couldn’t Load Thine"
              : limited
                ? "No " + (query ? "Matches" : subject) + " in the Last 7 Days"
                : query
                  ? "No Matches"
                  : "No " + subject + " Yet"
          }
          description={
            message ||
            (query ? "Try a shorter phrase or change the source." : "Record a conversation in Thine to see it here.")
          }
          actions={
            <ActionPanel>
              {refresh}
              {footer}
            </ActionPanel>
          }
        />
      ) : null}
      <List.Section
        title={(demo ? "Sample " : query ? "Matching " : "Recent ") + subject}
        subtitle={limited ? "Last 7 days" : undefined}
      >
        {items.map((item) => (
          <List.Item
            key={item.id}
            title={item.title}
            subtitle={item.excerpt.replace(/\s+/g, " ").slice(0, 110)}
            icon={kind === "note" ? Icon.Document : Icon.SpeechBubble}
            accessories={[...(item.provisional ? [{ tag: "Preliminary" }] : []), { text: formatWhen(item.when) }]}
            actions={
              <ActionPanel>
                <Action.Push
                  title={kind === "note" ? "Read Note" : "Read Summary"}
                  icon={Icon.Text}
                  target={<ReadEntry item={item} demo={demo} />}
                />
                {item.excerpt ? (
                  <Action.CopyToClipboard
                    title="Copy Excerpt"
                    icon={Icon.Clipboard}
                    content={item.excerpt}
                    concealed
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                ) : null}
                {refresh}
                {footer}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      {items.length >= limit && !loading && !demo ? (
        <List.Item
          icon={Icon.Plus}
          title="Show More"
          actions={
            <ActionPanel>
              <Action title="Show More" icon={Icon.Plus} onAction={() => setLimit((l) => l + 20)} />
            </ActionPanel>
          }
        />
      ) : null}
    </List>
  );
}

export default function Command() {
  const [state, change] = useState<"checking" | "connected" | "loggedOut" | "connecting">("checking");
  useEffect(() => {
    client
      .getTokens()
      .then((t) => change(t ? "connected" : "loggedOut"))
      .catch(() => change("loggedOut"));
  }, []);
  async function signIn() {
    if (state !== "loggedOut") return;
    change("connecting");
    change((await tryConnect()) ? "connected" : "loggedOut");
  }
  if (state === "connected") return <Browse demo={false} onDisconnect={disconnect} />;
  function disconnect() {
    change("loggedOut");
  }
  return (
    <List isLoading={state !== "loggedOut"} searchBarPlaceholder="Search Thine commands…">
      {state !== "checking" ? (
        <List.Section title="Thine">
          <List.Item
            title="Connect Thine"
            subtitle="Search summaries and meeting notes with any Thine account"
            icon="extension-icon.png"
            actions={
              <ActionPanel>
                <Action title="Connect Thine" icon={Icon.Link} onAction={signIn} />
                <SetupAction />
              </ActionPanel>
            }
          />
          <List.Item
            title="Explore Sample Conversations"
            subtitle="Try with fictional data"
            icon={Icon.SpeechBubble}
            actions={
              <ActionPanel>
                <Action.Push title="View Samples" icon={Icon.SpeechBubble} target={<Browse demo />} />
              </ActionPanel>
            }
          />
          <List.Item
            title="Setup Guide"
            subtitle="Free includes the last 7 days. Intelligence adds full history."
            icon={Icon.Book}
            actions={
              <ActionPanel>
                <SetupAction />
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}
    </List>
  );
}
