import { Action, ActionPanel, Detail, Icon, List, Toast, showToast, Keyboard, useNavigation } from "@raycast/api";
import { useEffect, useState } from "react";
import { client, connect } from "./auth";
import { Entry, Kind, literal, lookup, parseDetail, parseResults } from "./data";
import { samples } from "./samples";
import { call, PlanError } from "./service";

const setup = "https://www.thine.com/mcp";
function dateOf(item: Entry) {
  const date = new Date(item.when);
  return Number.isNaN(+date)
    ? ""
    : date.toLocaleString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
}
function SetupAction() {
  return <Action.OpenInBrowser title="Open Thine Setup Guide" url={setup} />;
}
function ReadEntry({ item, demo }: { item: Entry; demo: boolean }) {
  const [body, setBody] = useState(demo ? item.excerpt : "");
  const [failed, setFailed] = useState(false);
  const [version, retry] = useState(0);
  useEffect(() => {
    if (demo) return;
    const controller = new AbortController();
    const { signal } = controller;
    setFailed(false);
    call({ name: "fetch", arguments: { id: item.id } }, signal)
      .then((value) => {
        if (!signal.aborted) setBody(parseDetail(value) || item.excerpt || "No text available.");
      })
      .catch(() => {
        if (!signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [item, demo, version]);
  const display = failed ? "Could not open this result. Check your connection and try again." : body;
  return (
    <Detail
      navigationTitle={demo ? "Sample • Thine" : "Thine"}
      isLoading={!body && !failed}
      markdown={"# " + literal(item.title) + "\n\n" + literal(dateOf(item)) + "\n\n" + literal(display)}
      actions={
        <ActionPanel>
          {failed ? (
            <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={() => retry((v) => v + 1)} />
          ) : body ? (
            <Action.CopyToClipboard title="Copy Text" concealed content={body} />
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
  const [items, setItems] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [version, retry] = useState(0);
  const { pop } = useNavigation();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setMessage("");
    setLoading(true);
    setItems([]);
    const timer = setTimeout(
      async () => {
        try {
          const results = demo
            ? samples(kind, query)
            : parseResults(await call(lookup(kind, query, limit), signal), kind, !!query.trim());
          if (!signal.aborted) setItems(results);
        } catch (e) {
          if (signal.aborted) return;
          if (!(await client.getTokens().catch(() => undefined))) {
            onDisconnect?.();
            return;
          }
          if (!signal.aborted)
            setMessage(
              e instanceof PlanError
                ? "This account needs Thine MCP access."
                : "Check your connection or reconnect Thine in Raycast preferences.",
            );
        } finally {
          if (!signal.aborted) setLoading(false);
        }
      },
      demo ? 0 : query ? 350 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, kind, limit, version, demo, onDisconnect]);
  const refresh = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      onAction={() => retry((v) => v + 1)}
      shortcut={Keyboard.Shortcut.Common.Refresh}
    />
  );
  const footer = demo ? <Action title="Back to Sign in" icon={Icon.ArrowLeft} onAction={pop} /> : <SetupAction />;
  const subject = kind === "note" ? "Meeting Notes" : "Conversations";
  return (
    <List
      navigationTitle={demo ? "Thine • Sample Data" : "Thine"}
      filtering={false}
      isLoading={loading}
      searchText={query}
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
          title={message ? "Couldn’t Load Thine" : query ? "No Matches" : "No " + subject + " Yet"}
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
      <List.Section title={(demo ? "Sample " : query ? "Matching " : "Recent ") + subject}>
        {items.map((item) => (
          <List.Item
            key={item.id}
            title={item.title}
            subtitle={item.excerpt.replace(/\s+/g, " ").slice(0, 110)}
            icon={kind === "note" ? Icon.Document : Icon.SpeechBubble}
            accessories={[...(item.provisional ? [{ tag: "Preliminary" }] : []), { text: dateOf(item) }]}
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
              <Action title="Show More" onAction={() => setLimit((l) => l + 20)} />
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
    try {
      await connect();
      change("connected");
    } catch {
      change("loggedOut");
      await showToast({
        style: Toast.Style.Failure,
        title: "Thine didn't connect",
        message: "Try again and finish signing in through your browser.",
      });
    }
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
            subtitle="Read your conversations and meeting notes"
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
                <Action.Push title="View Samples" target={<Browse demo />} />
              </ActionPanel>
            }
          />
          <List.Item
            title="Setup Guide"
            subtitle="Access requires Thine Intelligence"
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
