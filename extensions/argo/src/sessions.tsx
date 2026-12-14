import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Detail,
  Form,
  Icon,
  List,
  getPreferenceValues,
  LocalStorage,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import type { LaunchProps } from "@raycast/api";
import { nativeComposer, RowCache } from "./session-state.js";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { Interaction, Message, Session } from "./protocol.js";
import { HubError, InteractionPreflightError, interactionIssue, safeMarkdown } from "./core.js";
import { errorText, recentKey, useBridges, useDraft, useHub } from "./hooks.js";
import { loadConnection } from "./connections.js";
import { DiscoverBridges, Setup } from "./onboarding.js";
import { portRange } from "./discovery.js";
import { interactionMarkdown, literal, originalParametersMarkdown } from "./interaction-format.js";
import { Compose } from "./compose.js";
import { ImageAccessory, ImageActions } from "./image-actions.js";
import { getCapture, readImage, releaseImage } from "./images.js";
import { messageMarkdown } from "./message-format.js";
import { hcTargetKey, type HcTarget } from "./herdr.js";
import { HerdrSession } from "./herdr-session.js";
import { useHerdr, hcGroup, hcStatus } from "./herdr-feed.js";
import { HerdrConnection } from "./herdr-connection.js";
import {
  LAST_CONVERSATION_KEY,
  parseSessionTarget,
  type ConversationTarget,
  type SessionTarget,
} from "./session-target.js";
export { LAST_CONVERSATION_KEY } from "./session-target.js";

export type Context = {
  bindingId?: string;
  profileId?: string;
  connectionKey?: string;
  recent?: boolean;
  captureId?: string;
};
export function parseLastConversation(raw: string): ConversationTarget {
  const value = parseSessionTarget(raw);
  if ("kind" in value) throw new Error("Not a bridge conversation");
  return value;
}
const project = (session: Session) => session.cwd.split(/[\\/]/).filter(Boolean).pop() || session.cwd || "No project";
const title = (session: Session) => session.name || project(session);
export function sessionStatus(session: Session): string {
  if (session.revoked) return "Unbound";
  if (!session.online || session.status === "offline") return "Offline";
  if (session.uncertainMessageId) return "Check Agent";
  return {
    ready: "Ready",
    busy: "Working",
    waiting: "Needs Input",
    connecting: "Connecting",
    unknown: "Check Agent",
    error: "Needs Attention",
  }[session.status];
}
export function sessionGroup(session: Session): "Needs Attention" | "Online" | "Offline" {
  if (session.revoked || !session.online || session.status === "offline") return "Offline";
  return session.uncertainMessageId || ["waiting", "unknown", "error"].includes(session.status)
    ? "Needs Attention"
    : "Online";
}
export function orderedSessions<T extends Session>(sessions: readonly T[]): T[] {
  const groups = ["Needs Attention", "Online", "Offline"];
  return [...sessions].sort(
    (a, b) =>
      groups.indexOf(sessionGroup(a)) - groups.indexOf(sessionGroup(b)) ||
      b.updatedAt - a.updatedAt ||
      a.name.localeCompare(b.name),
  );
}
const statusColor = (session: Session) =>
  sessionGroup(session) === "Offline"
    ? Color.SecondaryText
    : sessionGroup(session) === "Needs Attention"
      ? session.status === "error"
        ? Color.Red
        : Color.Orange
      : session.status === "ready"
        ? Color.Green
        : Color.Orange;
const knownOnline = (session: Session) =>
  session.online && !session.revoked && ["ready", "busy", "waiting"].includes(session.status);

export function messageStatus(message: Message): { label: string; explanation: string } {
  switch (message.state) {
    case "queued":
      return {
        label: "Queued",
        explanation: "Saved in the hub queue; not yet received by the Agent. It waits for the Agent to be ready.",
      };
    case "submitted":
      return {
        label: "Agent Receiving",
        explanation: "Forwarded to the Agent connection; receipt and completion are not yet confirmed.",
      };
    case "accepted":
      return {
        label: "Processing",
        explanation:
          message.role === "assistant"
            ? "The Agent is writing this reply; it may still change."
            : "The Agent acknowledged this message and is processing it. Completion is not yet confirmed.",
      };
    case "completed":
      return {
        label: "Completed",
        explanation:
          message.role === "assistant"
            ? "The Agent finished this reply."
            : "The Agent reported that this turn completed.",
      };
    case "failed":
      return {
        label: "Failed",
        explanation: "The Agent reported a failure. Review the details and original terminal before retrying.",
      };
    case "unknown":
      return {
        label: "Result Unknown",
        explanation:
          "Argo cannot confirm the result. Check the original Agent before retrying; this message is never replayed automatically.",
      };
  }
}

function PreferencesAction() {
  return <Action title="Open Argo Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />;
}

function SessionList({ notice, captureId }: { notice?: string; captureId?: string }) {
  const feed = useBridges();
  const { push } = useNavigation();
  const hc = useHerdr();
  const [source, setSource] = useState("all");
  const [selection, setSelection] = useState<string>();
  const refresh = () => {
    feed.reconnect();
    hc.reconnect();
  };
  const openHc = async (target: HcTarget) => {
    try {
      await LocalStorage.setItem(LAST_CONVERSATION_KEY, JSON.stringify(target));
      push(
        <HerdrSession
          target={target}
          captureId={captureId}
          onAllSessions={(onPop) => push(<SessionList captureId={captureId} />, onPop)}
        />,
      );
    } catch {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could Not Save Recent Session",
        message: "Check local storage and try again. No input was sent.",
      });
    }
  };
  const discoverAction = (
    <Action.Push
      title="Find Forwarded Bridges"
      icon={Icon.MagnifyingGlass}
      target={<DiscoverBridges onConnected={feed.reconnect} />}
    />
  );
  const setupAction = (
    <Action.Push
      title="Connection Setup"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<Setup onConnected={feed.reconnect} />}
    />
  );
  const actions = (
    <ActionPanel>
      {discoverAction}
      {setupAction}
      <Action
        title="Refresh Sessions"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={refresh}
      />
      <PreferencesAction />
    </ActionPanel>
  );
  const sessions = useMemo(
    () =>
      orderedSessions(
        feed.bridges.flatMap((bridge) =>
          bridge.sessions.map((session) => ({
            ...session,
            online: session.online && bridge.connection !== "offline" && !bridge.error,
            bridge,
          })),
        ),
      ),
    [feed.bridges],
  );
  return (
    <List
      isLoading={feed.loading || hc.loading}
      selectedItemId={selection}
      onSelectionChange={(id) => setSelection(id ?? undefined)}
      searchBarAccessory={
        <List.Dropdown tooltip="Session source" value={source} onChange={setSource}>
          <List.Dropdown.Item title="All Sources" value="all" />
          <List.Dropdown.Item title="Argo Bridges" value="argo" />
          <List.Dropdown.Item title="Herdr" value="hc" />
        </List.Dropdown>
      }
      navigationTitle="Argo · All Sessions"
      searchBarPlaceholder="Find a session, project, machine, bridge, or Agent"
      actions={actions}
    >
      <List.EmptyView
        title="No Matching Sessions"
        description="Try the session name, project, machine, or bridge. Clear search to connect another Agent."
        icon={Icon.MagnifyingGlass}
      />
      {notice ? <List.Item id="recent-notice" title={notice} icon={Icon.Info} actions={actions} /> : null}
      {feed.error ? (
        <List.Item
          id="connection-recovery"
          title="Saved Bridges Need Attention"
          subtitle={feed.error}
          icon={Icon.Warning}
          actions={actions}
        />
      ) : null}
      {!sessions.length && !hc.entries.length && !feed.loading && !hc.loading ? (
        <List.Item
          id="no-sessions"
          title="No Agents Connected Yet"
          subtitle="Open Herdr for local terminals, or connect an existing Agent through an Argo bridge"
          icon={Icon.Terminal}
          actions={actions}
        />
      ) : null}
      {["Needs Attention", "Online", "Offline"].map((group) => {
        const entries = source === "hc" ? [] : sessions.filter((session) => sessionGroup(session) === group);
        const terminals = source === "argo" ? [] : hc.entries.filter((entry) => hcGroup(entry) === group);
        return entries.length || terminals.length ? (
          <List.Section
            key={group}
            title={group}
            subtitle={`${entries.length + terminals.length} session${entries.length + terminals.length === 1 ? "" : "s"}`}
          >
            {terminals.map((entry) => {
              const state = hcStatus(entry);
              const color =
                hcGroup(entry) === "Offline"
                  ? Color.SecondaryText
                  : hcGroup(entry) === "Needs Attention"
                    ? Color.Orange
                    : state === "Idle"
                      ? Color.Green
                      : Color.Blue;
              const terminal = entry.terminal;
              const name =
                terminal.name ||
                (terminal.title as string) ||
                terminal.cwd.split("/").filter(Boolean).pop() ||
                terminal.address;
              return (
                <List.Item
                  key={hcTargetKey(entry.target)}
                  id={hcTargetKey(entry.target)}
                  title={name}
                  subtitle={`${terminal.cwd.split("/").filter(Boolean).pop() || "Terminal"} · ${entry.machine}`}
                  keywords={["herdr", "hc", terminal.cwd, terminal.address, entry.machine, ...(terminal.argv || [])]}
                  icon={{ source: Icon.Terminal, tintColor: color }}
                  accessories={[{ text: "Herdr" }, { tag: { value: state, color } }]}
                  actions={
                    <ActionPanel>
                      <Action
                        title={state === "Needs Input" ? "Respond in Raycast" : "Open Terminal Output"}
                        icon={Icon.Terminal}
                        onAction={() => openHc(entry.target)}
                      />
                      <Action
                        title="Refresh Sessions"
                        icon={Icon.ArrowClockwise}
                        shortcut={Keyboard.Shortcut.Common.Refresh}
                        onAction={refresh}
                      />
                      {setupAction}
                      <PreferencesAction />
                    </ActionPanel>
                  }
                />
              );
            })}
            {entries.map((session) => (
              <List.Item
                key={`${session.bridge.profile.id}:${session.id}`}
                id={`${session.bridge.profile.id}:${session.id}`}
                title={title(session)}
                subtitle={`${project(session)} · ${session.machine} · ${session.bridge.profile.name}`}
                keywords={[session.machine, session.adapter, session.name, session.cwd, session.bridge.profile.name]}
                icon={{ source: Icon.Terminal, tintColor: statusColor(session) }}
                accessories={[
                  { text: session.adapter === "claude" ? "Claude" : "Codex" },
                  {
                    date: new Date(session.updatedAt),
                    tooltip: `Latest activity: ${new Date(session.updatedAt).toLocaleString()}`,
                  },
                  { tag: { value: sessionStatus(session), color: statusColor(session) } },
                ]}
                actions={
                  <ActionPanel>
                    <Action
                      title={session.revoked ? "Session Unbound — Open Details" : "Open Conversation"}
                      icon={Icon.Message}
                      onAction={() =>
                        push(
                          <Conversation
                            bindingId={session.id}
                            profileId={session.bridge.profile.id}
                            connectionKey={session.bridge.connectionKey}
                            captureId={captureId}
                          />,
                        )
                      }
                    />
                    {discoverAction}
                    {setupAction}
                    <Action
                      title="Refresh Sessions"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={refresh}
                    />
                    <PreferencesAction />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        ) : null;
      })}
      <List.Section title="Connections" subtitle="Independent sources · Existing Agents stay in place">
        <List.Item
          id="herdr-connection"
          title={hc.name === "Herdr" ? "Herdr" : `Herdr · ${hc.name}`}
          subtitle={hc.error || "Direct local core · Includes its configured remote machines"}
          icon={{ source: hc.error ? Icon.Warning : Icon.Terminal, tintColor: hc.error ? Color.Orange : Color.Green }}
          accessories={[{ tag: hc.loading ? "Connecting" : hc.error ? "Unavailable" : "Connected" }]}
          actions={
            <ActionPanel>
              <Action title="Reconnect Herdr" icon={Icon.ArrowClockwise} onAction={hc.reconnect} />
              <Action.Push title="Herdr Connection Details" target={<HerdrConnection />} />
              {setupAction}
              <PreferencesAction />
            </ActionPanel>
          }
        />
        {feed.bridges.map((bridge) => (
          <List.Item
            key={bridge.profile.id}
            id={`bridge:${bridge.profile.id}`}
            title={bridge.profile.name}
            subtitle={bridge.error || bridge.address || "Checking private configuration…"}
            icon={{
              source: bridge.error || bridge.connection === "offline" ? Icon.Warning : Icon.Network,
              tintColor: bridge.connection === "live" && !bridge.error ? Color.Green : Color.Orange,
            }}
            accessories={[
              {
                tag:
                  bridge.error || bridge.connection === "offline"
                    ? "Unavailable"
                    : bridge.loading || bridge.connection === "connecting"
                      ? "Connecting"
                      : "Connected",
              },
            ]}
            actions={actions}
          />
        ))}
        <List.Item
          id="find-bridges"
          title="Find Forwarded Bridges"
          subtitle="Scan forwarded ports or copy server setup instructions"
          icon={Icon.MagnifyingGlass}
          actions={actions}
        />
        <List.Item
          id="connect-agent"
          title="Connect Agent…"
          subtitle="Pair an existing Agent or manage bridge connections"
          icon={Icon.Plus}
          keywords={["setup", "pair", "connect", "bridge"]}
          actions={
            <ActionPanel>
              {setupAction}
              {discoverAction}
              <PreferencesAction />
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}

type Respond = (
  request: Interaction,
  answer: { decision: "allow" | "deny" } | { answers: Record<string, string[]> },
) => Promise<boolean>;

function OriginalParametersAction({ request }: { request: Interaction }) {
  return (
    <Action.Push
      title="View Original Parameters"
      icon={Icon.Code}
      target={<Detail navigationTitle="Original Parameters" markdown={originalParametersMarkdown(request)} />}
    />
  );
}

function Approval({
  request,
  respond,
  issue,
  now = Date.now,
}: {
  request: Interaction;
  respond: Respond;
  issue?: string;
  now?: () => number | undefined;
}) {
  const { pop } = useNavigation();
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const close = () => {
    if (!active.current) return;
    active.current = false;
    pop();
  };
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [notice, setNotice] = useState<string>();
  const time = now();
  const unavailable =
    issue ||
    notice ||
    (time === undefined
      ? "Cannot verify bridge time. Refresh before approving."
      : request.state !== "pending"
        ? "This request is no longer pending."
        : request.expiresAt <= time
          ? "This request expired. Return to the conversation for a new request."
          : undefined);
  const pending = !unavailable;
  async function decide(decision: "allow" | "deny") {
    if (submitting.current) return;
    const currentTime = now();
    if (unavailable || currentTime === undefined || request.expiresAt <= currentTime) {
      const message = unavailable || "This request expired. Return to the conversation for a new request.";
      setNotice(message);
      await showToast({ style: Toast.Style.Failure, title: "Decision Not Submitted", message });
      return;
    }
    submitting.current = true;
    setBusy(true);
    try {
      if (await respond(request, { decision })) close();
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <Detail
      navigationTitle="Review Approval"
      isLoading={busy}
      markdown={`# ${safeMarkdown(request.title)}\n\n**${pending ? "Pending approval — review all parameters before allowing." : safeMarkdown(unavailable!)}**\n\n${interactionMarkdown(request)}\n\nExpires: ${new Date(request.expiresAt).toLocaleString()}`}
      actions={
        <ActionPanel>
          {pending ? (
            <>
              <Action title="Allow Request" icon={Icon.Checkmark} onAction={() => decide("allow")} />
              <Action
                title="Deny Request"
                icon={Icon.XMarkCircle}
                style={Action.Style.Destructive}
                shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
                onAction={() => decide("deny")}
              />
            </>
          ) : (
            <Action title="Back to Conversation" icon={Icon.ArrowLeft} onAction={close} />
          )}
          {!busy ? <OriginalParametersAction request={request} /> : null}
        </ActionPanel>
      }
    />
  );
}

function Questions({
  request,
  respond,
  issue,
  now = Date.now,
}: {
  request: Interaction;
  respond: Respond;
  issue?: string;
  now?: () => number | undefined;
}) {
  const { pop } = useNavigation();
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const close = () => {
    if (!active.current) return;
    active.current = false;
    pop();
  };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const questions = request.questions || [];
  return (
    <Form
      navigationTitle="Answer Agent Questions"
      isLoading={busy}
      enableDrafts={false}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Submit Answers"
            icon={Icon.ArrowUp}
            onSubmit={async (values: Record<string, string[] | string>) => {
              if (busy) return;
              const time = now();
              if (issue || time === undefined || request.state !== "pending" || request.expiresAt <= time) {
                setError(
                  issue ||
                    (time === undefined
                      ? "Cannot verify bridge time. Refresh the connection."
                      : "This request has expired. Refresh the conversation."),
                );
                return;
              }
              const answers: Record<string, string[]> = Object.create(null);
              for (const [index, question] of questions.entries()) {
                const selected = values[`options-${index}`];
                const custom = values[`custom-${index}`];
                answers[question.id] = [
                  ...(Array.isArray(selected) ? selected : []),
                  ...(typeof custom === "string" && custom.trim() ? [custom.trim()] : []),
                ];
                if (!answers[question.id]!.length) {
                  setError("Answer every question before submitting.");
                  return;
                }
                if (
                  answers[question.id]!.length > 50 ||
                  answers[question.id]!.some((answer) => answer.length > 10_000)
                ) {
                  setError("Maximum 50 answers per question and 10,000 characters per answer.");
                  return;
                }
              }
              if (!questions.length) {
                setError("No questions were provided. Refresh the conversation.");
                return;
              }
              setBusy(true);
              try {
                if (await respond(request, { answers })) close();
              } finally {
                setBusy(false);
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        title={request.title}
        text={request.detail || "Select options and/or enter your own answer for each question."}
      />
      {issue || error ? <Form.Description title="Cannot Submit" text={issue || error!} /> : null}
      {questions.map((question, index) => (
        <Fragment key={question.id}>
          <Form.Description text={question.question} />
          {question.options.length ? (
            <Form.TagPicker id={`options-${index}`} title="Select Answers">
              {question.options.map((option, optionIndex) => (
                <Form.TagPicker.Item key={optionIndex} value={option} title={option} />
              ))}
            </Form.TagPicker>
          ) : null}
          <Form.TextArea id={`custom-${index}`} title="Your Answer" placeholder="Optional when options are selected" />
        </Fragment>
      ))}
    </Form>
  );
}

// This mounted review owns a live subscription, rather than a frozen pushed request/callback.
function InteractionReview({
  request,
  bindingId,
  profileId,
  connectionKey,
  generation,
}: {
  request: Interaction;
  bindingId: string;
  profileId: string;
  connectionKey?: string;
  generation: string;
}) {
  const feed = useHub(bindingId, profileId, connectionKey);
  const [, setTick] = useState(0);
  const submitting = useRef(false);
  const [decisionIssue, setDecisionIssue] = useState<string>();
  const client = feed.hub.current;
  useEffect(() => {
    const time = client?.now();
    if (time === undefined || time >= request.expiresAt) return;
    const timer = setTimeout(
      () => setTick((value) => value + 1),
      Math.min(request.expiresAt - time + 1, 2_147_483_647),
    );
    return () => clearTimeout(timer);
  }, [client, feed.snapshot, request.expiresAt]);
  const issue =
    decisionIssue ||
    (feed.loading
      ? "Checking the current request…"
      : feed.error ||
        (feed.connection !== "live"
          ? "Bridge disconnected. Reconnect before approving."
          : !feed.snapshot || !client
            ? "Request unavailable. Return to the conversation."
            : interactionIssue(feed.snapshot, generation, request, client.now())));
  const respond: Respond = async (reviewed, answer) => {
    if (submitting.current) return false;
    if (issue || !client) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Decision Not Submitted",
        message: issue || "Bridge disconnected.",
      });
      return false;
    }
    submitting.current = true;
    try {
      await client.answerInteraction(bindingId, generation, reviewed, answer);
      await showToast({
        style: Toast.Style.Success,
        title: "Decision Submitted",
        message: "Sent to the bridge. Native Agent confirmation is separate.",
      });
      return true;
    } catch (cause) {
      const message =
        cause instanceof HubError || cause instanceof InteractionPreflightError
          ? cause.message
          : "Decision delivery is unknown. Check the original Agent; do not submit it again.";
      if (!(cause instanceof InteractionPreflightError)) setDecisionIssue(message);
      await showToast({
        style: Toast.Style.Failure,
        title:
          cause instanceof HubError || cause instanceof InteractionPreflightError
            ? "Decision Not Submitted"
            : "Decision Delivery Unknown",
        message,
      });
      await feed.refresh();
      return false;
    } finally {
      submitting.current = false;
    }
  };
  const props = { request, respond, issue, now: () => client?.now() };
  return request.kind === "approval" ? <Approval {...props} /> : <Questions {...props} />;
}

function interactionGroups(requests: Interaction[], now?: number) {
  const active: Interaction[] = [],
    history: Interaction[] = [];
  for (const request of requests) {
    if (
      request.state === "submitted" ||
      (request.state === "pending" && (now === undefined || request.expiresAt > now))
    )
      active.push(request);
    else history.push(request);
  }
  return { active, history };
}

function RequestHistory({
  bindingId,
  profileId,
  connectionKey,
}: {
  bindingId: string;
  profileId: string;
  connectionKey?: string;
}) {
  const feed = useHub(bindingId, profileId, connectionKey);
  const [visible, setVisible] = useState(20);
  const [search, setSearch] = useState("");
  const sync = feed.snapshot?.sync;
  const generation = feed.snapshot?.session?.generation;
  const client = feed.hub.current;
  const [page, setPage] = useState<{ items: Interaction[]; next?: number }>({ items: [] });
  const [reading, setReading] = useState(false);
  const [failure, setFailure] = useState<{ before?: number }>();
  const seq = useRef(0);
  const loadPage = async (before?: number) => {
    if (!client || !sync) return;
    const id = ++seq.current;
    setReading(true);
    setFailure(undefined);
    try {
      const result = await client.history(bindingId, search, before);
      if (id !== seq.current) return;
      if (result.generation !== generation) throw new Error("Session changed");
      setPage((previous) => ({
        items: before ? [...previous.items, ...result.interactions] : result.interactions,
        next: result.next,
      }));
    } catch {
      if (id === seq.current) setFailure({ before });
    } finally {
      if (id === seq.current) setReading(false);
    }
  };
  useEffect(() => {
    if (!sync || !client) return;
    setPage({ items: [] });
    setFailure(undefined);
    const timer = setTimeout(() => void loadPage(), search ? 150 : 0);
    return () => {
      clearTimeout(timer);
      seq.current++;
    };
  }, [bindingId, client, generation, sync?.epoch, sync?.historyCount, search]);
  const requests = sync
    ? page.items
    : interactionGroups(feed.snapshot?.interactions || [], feed.hub.current?.now())
        .history.reverse()
        .filter((request) => `${request.title} ${request.detail}`.toLowerCase().includes(search.toLowerCase()));
  const more = sync ? page.next !== undefined : requests.length > visible;
  const failureMessage = failure
    ? failure.before === undefined
      ? "Could not load request history. Retry to try again."
      : "Could not load more requests. Earlier results are still shown."
    : undefined;
  const retry = () => {
    if (reading) return;
    if (sync && client) void loadPage(failure?.before);
    else feed.reconnect();
  };
  const retryAction = <Action title="Refresh History" icon={Icon.ArrowClockwise} onAction={retry} />;
  return (
    <List
      navigationTitle="Approval & Question History"
      isLoading={feed.loading || reading}
      isShowingDetail
      searchBarPlaceholder="Search all completed requests…"
      filtering={false}
      actions={<ActionPanel>{retryAction}</ActionPanel>}
      searchText={search}
      onSearchTextChange={(value) => {
        setSearch(value);
        setVisible(20);
      }}
    >
      <List.EmptyView
        title={failure || feed.error ? "History Unavailable" : "No Completed Requests"}
        description={failureMessage || feed.error || "Pending and submitted requests stay in the conversation."}
      />
      {failure && requests.length > 0 ? (
        <List.Item
          id="history-load-error"
          title="Could Not Load More Requests"
          icon={Icon.Warning}
          detail={<List.Item.Detail markdown={failureMessage} />}
          actions={<ActionPanel>{retryAction}</ActionPanel>}
        />
      ) : null}
      {(sync ? requests : requests.slice(0, visible)).map((request) => (
        <List.Item
          key={request.requestId}
          id={`history:${request.requestId}`}
          title={request.title}
          subtitle={request.state === "pending" ? "expired" : request.state}
          icon={request.kind === "approval" ? Icon.Shield : Icon.QuestionMarkCircle}
          detail={
            <List.Item.Detail
              markdown={`# ${safeMarkdown(request.title)}\n\n${interactionMarkdown(request)}\n\nState: ${request.state === "pending" ? "expired" : request.state}\n\nRead-only history. No decision can be submitted here.`}
            />
          }
          actions={
            <ActionPanel>
              <OriginalParametersAction request={request} />
              {retryAction}
            </ActionPanel>
          }
        />
      ))}
      {more ? (
        <List.Item
          id="more-requests"
          title="Show More Requests"
          subtitle={
            sync ? `${requests.length} shown` : `${Math.min(visible, requests.length)} of ${requests.length} shown`
          }
          icon={Icon.Ellipsis}
          detail={
            <List.Item.Detail markdown="Show the next 20 completed or expired requests. This does not submit or replay any decision." />
          }
          actions={
            <ActionPanel>
              <Action
                title="Show More Requests"
                onAction={() => (sync ? !reading && void loadPage(page.next) : setVisible((previous) => previous + 20))}
              />
            </ActionPanel>
          }
        />
      ) : null}
    </List>
  );
}

type ConversationSelection = { generation?: string; selectedItemId?: string; replyTo?: string };
type SelectionEvent =
  | { type: "snapshot"; generation: string; messages: readonly Message[] }
  | { type: "send"; messageId: string }
  | { type: "select"; id: string | null }
  | { type: "latest"; messages: readonly Message[] };

export function conversationSelection(state: ConversationSelection, event: SelectionEvent): ConversationSelection {
  if (event.type === "send") return { ...state, replyTo: event.messageId };
  if (event.type === "latest") {
    const latest = event.messages
      .filter((message) => message.role === "assistant")
      .reduce<Message | undefined>(
        (newest, message) => (!newest || message.createdAt > newest.createdAt ? message : newest),
        undefined,
      );
    return latest ? { ...state, selectedItemId: latest.id, replyTo: undefined } : state;
  }
  if (event.type === "select") {
    // Loading defaults and callbacks acknowledging our own selection aren't user navigation.
    if (!state.generation || event.id === null || event.id === state.selectedItemId) return state;
    return { ...state, selectedItemId: event.id, replyTo: undefined };
  }
  const initial = state.generation !== event.generation;
  const candidates = event.messages.filter(
    (message) =>
      message.role === "assistant" && (initial || Boolean(state.replyTo && message.replyTo === state.replyTo)),
  );
  const latest = (messages: readonly Message[]) =>
    messages.reduce<Message | undefined>(
      (newest, message) => (!newest || message.createdAt > newest.createdAt ? message : newest),
      undefined,
    );
  const selectedItemId =
    latest(candidates)?.id ??
    (!initial && state.replyTo && event.messages.some((m) => m.role === "user" && m.id === state.replyTo)
      ? state.replyTo
      : undefined) ??
    (initial ? (latest(event.messages)?.id ?? "empty") : state.selectedItemId);
  if (initial) return { generation: event.generation, selectedItemId };
  return selectedItemId === state.selectedItemId ? state : { ...state, selectedItemId };
}

export function sendUnavailable(session: Session | undefined, live: boolean): string | undefined {
  const state = nativeComposer(session, live);
  return state.kind === "blocked" ? state.hint : undefined;
}

function FullWidthReader({
  bindingId,
  profileId,
  connectionKey,
  generation,
  initialMessage,
}: {
  bindingId: string;
  profileId: string;
  connectionKey?: string;
  generation: string;
  initialMessage: Message;
}) {
  const feed = useHub(bindingId, profileId, connectionKey);
  const { pop } = useNavigation();
  const [selected, setSelected] = useState(initialMessage);
  const snapshot = feed.snapshot;
  const session = snapshot?.session;
  const unavailable =
    Boolean(feed.error) ||
    feed.connection === "offline" ||
    Boolean(connectionKey && feed.connectionKey && connectionKey !== feed.connectionKey) ||
    Boolean(session && (session.generation !== generation || session.revoked || session.uncertainMessageId));
  const liveMessage = unavailable ? undefined : snapshot?.messages.find((message) => message.id === selected.id);
  const message = liveMessage ?? selected;
  useEffect(() => {
    if (liveMessage) setSelected(liveMessage);
  }, [liveMessage]);
  const latestReply = unavailable ? undefined : snapshot?.messages.findLast((message) => message.role === "assistant");
  const newer = latestReply && latestReply.createdAt > message.createdAt;
  return (
    <Detail
      navigationTitle={newer ? "Full Width · New Reply" : "Full Width"}
      markdown={
        unavailable
          ? "This conversation is no longer available. Return to the split view to reconnect or review its state."
          : messageMarkdown(message.text) + (message.image ? "\n\n📎 Image attached" : "")
      }
      actions={
        <ActionPanel>
          <Action
            title="Back to Split View"
            icon={Icon.List}
            shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
            onAction={pop}
          />
          {newer && (
            <Action
              title="Jump to Latest Reply"
              icon={Icon.ArrowDown}
              shortcut={{ modifiers: ["cmd"], key: "j" }}
              onAction={() => setSelected(latestReply)}
            />
          )}
          {!unavailable && (
            <Action.CopyToClipboard
              title="Copy Selected Message"
              content={message.text}
              shortcut={{ modifiers: ["cmd"], key: "c" }}
            />
          )}
        </ActionPanel>
      }
    />
  );
}

function Conversation({
  onUnavailable,
  bindingId,
  profileId,
  connectionKey,
  captureId,
}: {
  bindingId: string;
  profileId: string;
  connectionKey?: string;
  captureId?: string;
  onUnavailable?: (reason: string) => void;
}) {
  const feed = useHub(bindingId, profileId, connectionKey);
  const { push } = useNavigation();
  const [identity, setIdentity] = useState(connectionKey);
  if (!identity && feed.connectionKey) setIdentity(feed.connectionKey);
  const connectionChanged = Boolean(identity && feed.connectionKey && identity !== feed.connectionKey);
  const draft = useDraft(bindingId, identity);
  const navigation = useRef(0);
  const activeDraft = useRef(draft);
  activeDraft.current = draft;
  const [progress, setProgress] = useState<string>();
  const latestSend = useRef<(text: string, generation?: string, imageId?: string) => Promise<boolean>>(
    async () => false,
  );
  const openedCapture = useRef<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [detached, setDetached] = useState(false);
  const lock = useRef(false);
  const [older, setOlder] = useState<Message[]>([]);
  const [more, setMore] = useState<boolean>();
  const [priorPage, setPriorPage] = useState<typeof feed.snapshot>();
  const [selection, setSelection] = useState<ConversationSelection>({});
  const snapshot = connectionChanged ? undefined : feed.snapshot;
  const session = snapshot?.session;
  const generation = session?.generation;
  // Until the first history read the live feed owns one bounded page. Preserve
  // rows that roll off the page once the reader crosses that boundary.
  if (
    snapshot &&
    snapshot !== priorPage &&
    (priorPage?.session.generation !== generation ||
      priorPage?.messages[0]?.id !== snapshot.messages[0]?.id ||
      snapshot.outsidePage?.length)
  ) {
    setPriorPage(snapshot);
    if (priorPage && generation === priorPage.session.generation) {
      const oldest = snapshot.messages[0]?.createdAt;
      const displaced =
        snapshot.outsidePage ?? priorPage.messages.filter((m) => oldest !== undefined && m.createdAt < oldest);
      if (displaced.length && (older.length || displaced.some((m) => m.id === selection.selectedItemId))) {
        const merged = new Map(older.map((m) => [m.id, m]));
        for (const row of displaced) merged.set(row.id, row);
        setOlder([...merged.values()]);
      }
    }
  }
  const [clockTick, tick] = useState(0);
  const requests = useMemo(
    () => interactionGroups(snapshot?.interactions || [], feed.hub.current?.now()),
    [snapshot, clockTick],
  );
  const historyCount = (snapshot?.sync?.historyCount ?? 0) + requests.history.length;
  const expiry = requests.active.reduce(
    (n, item) => (item.state === "pending" ? Math.min(n, item.expiresAt) : n),
    Infinity,
  );
  useEffect(() => {
    if (!Number.isFinite(expiry)) return;
    const now = feed.hub.current?.now();
    if (now === undefined || expiry <= now) return;
    const timer = setTimeout(
      () => {
        tick((value) => value + 1);
        void feed.refresh();
      },
      Math.min(expiry - now + 1, 2147483647),
    );
    return () => clearTimeout(timer);
  }, [expiry, feed.snapshot]);
  let currentSelection = snapshot
    ? conversationSelection(selection, {
        type: "snapshot",
        generation: snapshot.session.generation,
        messages: snapshot.messages,
      })
    : selection;
  if (
    snapshot &&
    ((currentSelection.selectedItemId?.startsWith("request:") &&
      !requests.active.some((request) => `request:${request.requestId}` === currentSelection.selectedItemId)) ||
      (currentSelection.selectedItemId === "empty" &&
        requests.active.length + historyCount + snapshot.messages.length > 0))
  ) {
    currentSelection = {
      ...currentSelection,
      selectedItemId:
        snapshot.messages.findLast((message) => message.role === "assistant")?.id ??
        snapshot.messages.at(-1)?.id ??
        (requests.active[0] ? `request:${requests.active[0].requestId}` : "request-history"),
    };
  }
  // Resolve before rendering List so its first selected item isn't the status row.
  if (currentSelection !== selection) setSelection(currentSelection);
  useEffect(() => {
    setOlder([]);
    setMore(undefined);
  }, [generation, identity]);
  useEffect(() => {
    if (!identity || connectionChanged || !session || session.revoked) return;
    void Promise.all([
      LocalStorage.setItem(recentKey(identity), bindingId),
      LocalStorage.setItem(LAST_CONVERSATION_KEY, JSON.stringify({ profileId, bindingId, connectionKey: identity })),
    ]).catch(() => showToast({ style: Toast.Style.Failure, title: "Could not save the recent session" }));
  }, [bindingId, profileId, identity, connectionChanged, session?.generation]);

  useEffect(() => {
    if (!onUnavailable || !feed.invalidTarget || !identity || session) return;
    let active = true;
    void (async () => {
      if (feed.invalidTarget === "missing" && !captureId) {
        try {
          const raw = await LocalStorage.getItem<string>(LAST_CONVERSATION_KEY);
          const prior = raw && parseSessionTarget(raw);
          if (
            active &&
            prior &&
            !("kind" in prior) &&
            prior.profileId === profileId &&
            prior.bindingId === bindingId &&
            prior.connectionKey === identity
          )
            await LocalStorage.removeItem(LAST_CONVERSATION_KEY);
          if (!raw && active && (await LocalStorage.getItem(recentKey(identity))) === bindingId)
            await LocalStorage.removeItem(recentKey(identity));
        } catch {
          /* Keep ambiguous references. */
        }
      }
      if (active) onUnavailable("Recent Session Unavailable — Choose a Session Below");
    })();
    return () => {
      active = false;
    };
  }, [feed.invalidTarget, identity, session, bindingId, profileId, captureId, onUnavailable]);
  async function run(operation: () => Promise<number | void>, success: string): Promise<boolean> {
    if (lock.current) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Another Request Is Still Running",
        message: "Your draft is kept. Wait for the current request before trying again.",
      });
      return false;
    }
    lock.current = true;
    setBusy(true);
    try {
      const cursor = await operation();
      await showToast({
        style: Toast.Style.Success,
        title: success,
        message: "Submitted to the hub; agent completion is reported separately.",
      });
      void feed.refresh(cursor ?? undefined);
      return true;
    } catch (cause) {
      await showToast({
        style: Toast.Style.Failure,
        title: cause instanceof HubError ? "Request rejected" : "Delivery unknown",
        message:
          cause instanceof HubError
            ? cause.message
            : "Refresh before retrying. A retry of the same message uses its original ID.",
      });
      await feed.refresh();
      return false;
    } finally {
      lock.current = false;
      setProgress(undefined);
      setBusy(false);
    }
  }
  async function send(text: string, expectedGeneration?: string, imageId?: string): Promise<boolean> {
    const unavailable =
      draft.issue ||
      (connectionChanged
        ? "Bridge connection changed. Open this session again from All Sessions; your original draft is kept."
        : expectedGeneration && expectedGeneration !== generation
          ? "This Agent session changed while composing. Your draft is kept. Reopen Compose before sending."
          : detached
            ? "This session was unbound. Connect an Agent before sending."
            : !draft.ready
              ? "Your local draft is still loading. Wait before sending."
              : sendUnavailable(session, Boolean(feed.hub.current && feed.connection === "live" && !feed.error)));
    if (unavailable || !session) {
      await showToast({ style: Toast.Style.Failure, title: "Message Not Sent", message: unavailable });
      return false;
    }
    if (!text.trim() || text.length > 100_000) {
      await showToast({ style: Toast.Style.Failure, title: "Enter a message of 1–100,000 characters" });
      return false;
    }
    if (imageId && !session.capabilities.images) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Image Not Sent",
        message: "This connection needs an image-capable bridge and connector update. Your text and image are kept.",
      });
      return false;
    }
    const client = feed.hub.current!;
    const atSend = navigation.current;
    const sent = await run(
      async () => {
        let attempt;
        let cursor;
        let image;
        try {
          setProgress(imageId ? "Checking image…" : "Saving message…");
          image = imageId ? await readImage(imageId) : undefined;
          const fingerprint = image
            ? JSON.stringify([image.name, image.mimeType, image.size, image.sha256])
            : undefined;
          attempt = await draft.prepare(text, session.generation, imageId, fingerprint);
        } catch (cause) {
          const error = new HubError(0);
          error.message = cause instanceof Error ? cause.message : "Could not save the pending message locally.";
          throw error;
        }
        if (client !== feed.hub.current) {
          // Keep the marker if this was an explicit retry of an uncertain operation.
          if (!draft.uncertain) await draft.reject(attempt.id);
          throw new HubError(409);
        }
        setProgress(image ? "Uploading image and message…" : "Submitting message…");
        // Arm before I/O: a reply can arrive through the subscription before POST resolves.
        if (navigation.current === atSend)
          setSelection((previous) => conversationSelection(previous, { type: "send", messageId: attempt.id }));
        try {
          cursor = await client.mutate(bindingId, "/messages", {
            messageId: attempt.id,
            generation: attempt.generation,
            text,
            ...(image ? { image } : {}),
          });
        } catch (cause) {
          if (cause instanceof HubError && [400, 401, 403, 404, 409, 422].includes(cause.status)) {
            try {
              // Only a verified absence can release the durable retry ID.
              if (snapshot?.sync) {
                const found = await client.lookup(bindingId, attempt.id);
                if (found.generation === attempt.generation && found.message === null) await draft.reject(attempt.id);
              } else {
                // Older bridges require the full history walk.
                let page = await client.snapshot(bindingId);
                const checkedGeneration = page.session.generation;
                while (!page.messages.some((message) => message.id === attempt.id)) {
                  if (!page.hasMore) {
                    await draft.reject(attempt.id);
                    break;
                  }
                  const before = Math.min(...page.messages.map((message) => message.createdAt));
                  if (!page.messages.length || !Number.isFinite(before)) break;
                  page = await client.snapshot(bindingId, before);
                  if (
                    page.session.generation !== checkedGeneration ||
                    page.messages.some((message) => message.createdAt >= before)
                  )
                    break;
                }
              }
            } catch {
              // Unavailable history or storage leaves delivery uncertain and preserves the original ID.
            }
          }
          throw cause;
        }
        const cleared = await draft.clearIf(text, imageId, attempt.id);
        if (cleared && imageId)
          void releaseImage(imageId).catch(() =>
            showToast({ style: Toast.Style.Failure, title: "Message sent, but image cache cleanup failed" }),
          );
        return cursor;
      },
      session.status === "ready" ? "Message queued for Agent" : "Queued — waiting for Agent",
    );
    return sent;
  }
  latestSend.current = send;

  async function checkDelivery() {
    const client = feed.hub.current;
    const prior = draft.uncertain;
    if (!prior || !client || !snapshot?.sync || lock.current) return feed.refresh();
    lock.current = true;
    setBusy(true);
    try {
      const { message, generation: checked } = await client.lookup(bindingId, prior.id);
      if (client !== feed.hub.current || checked !== prior.generation) return;
      if (
        !message ||
        message.role !== "user" ||
        message.id !== prior.id ||
        message.text !== prior.text ||
        prior.imageFingerprint !==
          (message.image
            ? JSON.stringify([message.image.name, message.image.mimeType, message.image.size, message.image.sha256])
            : undefined)
      ) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Delivery Still Unconfirmed",
          message: "Check the original Agent before retrying this ID.",
        });
        return;
      }
      if (message.state === "failed") await draft.reject(prior.id);
      else {
        const cleared = await draft.clearIf(prior.text, prior.imageId, prior.id);
        if (cleared && prior.imageId) await releaseImage(prior.imageId);
      }
      await feed.refresh();
      await showToast({
        style: Toast.Style.Success,
        title: "Bridge Received Message",
        message: messageStatus(message).explanation,
      });
    } catch {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could Not Verify Delivery",
        message: "Refresh before checking again.",
      });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const canAct = Boolean(
    !connectionChanged &&
    !detached &&
    session &&
    knownOnline(session) &&
    feed.connection === "live" &&
    !feed.error &&
    !busy,
  );
  const composer = nativeComposer(session, feed.connection === "live" && !feed.error);
  const canSend = Boolean(canAct && composer.kind !== "blocked" && !draft.issue && draft.ready);
  const sendTitle = composer.kind === "queue" ? "Queue Message" : "Send Message";
  const allMessages = useMemo(() => {
    const rows = snapshot?.messages ?? [];
    if (!older.length || connectionChanged || !session || selection.generation !== generation)
      return [...rows].reverse();
    const combined = new Map([...older, ...rows].map((message) => [message.id, message]));
    return [...combined.values()].sort((a, b) => b.createdAt - a.createdAt);
  }, [snapshot?.messages, older, generation, selection.generation, connectionChanged]);
  const cache = useMemo(() => new RowCache(), [identity, generation]);
  const display = useMemo(() => {
    cache.retain(new Set(allMessages.map((m) => m.id)));
    return allMessages.map((message) =>
      cache.get(
        message.id,
        message.text,
        String(message.createdAt) + ":" + (message.image?.sha256 ?? ""),
        () => messageMarkdown(message.text) + (message.image ? "\n\n📎 Image attached" : ""),
        message.createdAt,
      ),
    );
  }, [allMessages, cache]);
  const selectedIndex = allMessages.findIndex((m) => m.id === currentSelection.selectedItemId);
  const selectedMessage = allMessages[selectedIndex];
  const latestIndex = allMessages.findIndex((m) => m.role === "assistant");
  const newer = latestIndex >= 0 && selectedIndex > latestIndex;
  async function loadOlder() {
    if (connectionChanged || !feed.hub.current || lock.current || !allMessages.length) return;
    lock.current = true;
    setBusy(true);
    try {
      const client = feed.hub.current;
      const page = await client.snapshot(bindingId, allMessages.at(-1)!.createdAt, null);
      if (client !== feed.hub.current) return;
      if (page.session.generation !== generation) {
        setOlder([]);
        await feed.refresh();
        return;
      }
      setOlder((previous) => [
        ...new Map([...previous, ...page.messages].map((message) => [message.id, message])).values(),
      ]);
      setMore(page.hasMore);
    } catch (cause) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not load older messages",
        message: errorText(cause),
      });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function detach() {
    const client = feed.hub.current;
    if (
      connectionChanged ||
      !session ||
      !client ||
      !(await confirmAlert({
        title: "Unbind this terminal session?",
        message: `${title(session)}\nThis revokes the binding, not the terminal agent itself.`,
        primaryAction: { title: "Unbind Session", style: Alert.ActionStyle.Destructive },
        dismissAction: { title: "Cancel" },
      }))
    )
      return;
    if (await run(() => client.mutate(bindingId, "", undefined, "DELETE"), "Session unbound")) {
      setDetached(true);
      draft.change("");
      try {
        if (identity && (await LocalStorage.getItem<string>(recentKey(identity))) === bindingId)
          await LocalStorage.removeItem(recentKey(identity));
        const raw = await LocalStorage.getItem<string>(LAST_CONVERSATION_KEY);
        if (raw) {
          const saved = parseSessionTarget(raw);
          if (
            !("kind" in saved) &&
            saved.profileId === profileId &&
            saved.bindingId === bindingId &&
            saved.connectionKey === identity
          )
            await LocalStorage.removeItem(LAST_CONVERSATION_KEY);
        }
      } catch {
        await showToast({ style: Toast.Style.Failure, title: "Unbound, but could not clear the recent binding" });
      }
    }
  }
  function openCompose(selectedImage = draft.imageId) {
    push(
      <Compose
        text={activeDraft.current.text}
        change={activeDraft.current.change}
        imageId={selectedImage}
        changeImage={draft.changeImage}
        imageUnavailable={
          session?.capabilities.images
            ? undefined
            : "Images require an updated image-capable bridge and connector. Text messages still work."
        }
        send={(text, imageId) => latestSend.current(text, generation, imageId)}
      />,
    );
  }
  async function attachCapture(active: () => boolean = () => true) {
    if (!captureId || !draft.ready) return;
    try {
      if (
        draft.imageId &&
        draft.imageId !== captureId &&
        !(await confirmAlert({
          title: "Replace Draft Image?",
          message: "Your current comment is kept. The new screenshot will replace its image.",
          primaryAction: { title: "Use Screenshot" },
          dismissAction: { title: "Keep Draft Image" },
        }))
      )
        return;
      if (!active()) return;
      await draft.changeImage(captureId);
      if (draft.imageId && draft.imageId !== captureId) await releaseImage(draft.imageId).catch(() => {});
    } catch (cause) {
      if (active())
        await showToast({
          style: Toast.Style.Failure,
          title: "Screenshot Kept",
          message:
            cause instanceof Error
              ? cause.message
              : "Could not attach the screenshot. Resolve the saved draft and try Attach Captured Image.",
        });
    }
  }
  useEffect(() => {
    if (!captureId || !draft.ready || !generation || openedCapture.current === captureId) return;
    openedCapture.current = captureId;
    let active = true;
    void attachCapture(() => active);
    return () => {
      active = false;
    };
  }, [captureId, draft.ready, generation]);

  const pendingReview = requests.active.find(
    (r) =>
      r.state === "pending" &&
      (r.kind === "approval" ? session?.capabilities.approvals : session?.capabilities.questions),
  );
  function commonActions() {
    return (
      <>
        {feed.connection === "offline" && !busy && !detached ? (
          <Action title="Reconnect Bridge" icon={Icon.ArrowClockwise} onAction={feed.reconnect} />
        ) : null}
        {!connectionChanged && session?.online && session.uncertainMessageId && feed.connection === "live" && !busy ? (
          <Action
            title="Resume Queue After Checking Agent…"
            icon={Icon.Play}
            onAction={async () => {
              const client = feed.hub.current;
              if (
                client &&
                (await confirmAlert({
                  title: "Have you checked the original Agent?",
                  message:
                    "Confirm the Agent is idle and inspect the uncertain prompt's result. This releases queued prompts without replaying or completing the uncertain one.",
                  primaryAction: { title: "I Checked, Resume Queue", style: Alert.ActionStyle.Destructive },
                }))
              ) {
                if (client !== feed.hub.current) return;
                await run(
                  () =>
                    client.mutate(bindingId, "/reconcile", {
                      generation: session.generation,
                      messageId: session.uncertainMessageId,
                    }),
                  "Queue resumed",
                );
              }
            }}
          />
        ) : null}
        {canAct &&
        pendingReview &&
        session &&
        currentSelection.selectedItemId !== `request:${pendingReview.requestId}` ? (
          <Action.Push
            title={pendingReview.kind === "approval" ? "Review Pending Approval" : "Review Pending Questions"}
            icon={Icon.QuestionMarkCircle}
            target={
              <InteractionReview
                request={pendingReview}
                bindingId={bindingId}
                profileId={profileId}
                connectionKey={identity}
                generation={session.generation}
              />
            }
          />
        ) : null}
        {draft.text.trim() && !busy && canSend && !draft.uncertain ? (
          <Action
            title={sendTitle}
            icon={Icon.ArrowUp}
            onAction={() => latestSend.current(activeDraft.current.text, generation, activeDraft.current.imageId)}
          />
        ) : null}
        <Action
          title={canSend ? "Compose Message" : "Compose Local Draft"}
          icon={Icon.Pencil}
          shortcut={Keyboard.Shortcut.Common.New}
          onAction={() => {
            if (!draft.ready) {
              void showToast({
                style: Toast.Style.Failure,
                title: "Draft Storage Not Ready",
                message: "Wait for your draft to restore, or use Connection Setup to configure a bridge first.",
              });
              return;
            }
            openCompose();
          }}
        />
        {selectedMessage &&
        generation &&
        !session?.uncertainMessageId &&
        !draft.uncertain &&
        !draft.issue &&
        canAct &&
        !requests.active.length ? (
          <Action.Push
            title="Read Full Width"
            icon={Icon.List}
            shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
            target={
              <FullWidthReader
                bindingId={bindingId}
                profileId={profileId}
                connectionKey={identity}
                generation={generation}
                initialMessage={selectedMessage}
              />
            }
          />
        ) : null}
        {draft.ready && !busy && !connectionChanged && !draft.uncertain ? (
          <ImageActions imageId={draft.imageId} changeImage={draft.changeImage} />
        ) : null}
        {captureId && captureId !== draft.imageId ? (
          <Action title="Attach Captured Image" icon={Icon.Image} onAction={() => attachCapture()} />
        ) : null}
        <Action
          title="Jump to Latest Reply"
          icon={Icon.ArrowDown}
          shortcut={{ modifiers: ["cmd"], key: "j" }}
          onAction={() => {
            if (!allMessages.some((message) => message.role === "assistant")) {
              void showToast({
                style: Toast.Style.Failure,
                title: "No Agent Replies Yet",
                message: "A reply will appear after the Agent receives and processes a message.",
              });
              return;
            }
            setSelection((previous) => conversationSelection(previous, { type: "latest", messages: allMessages }));
          }}
        />
        <Action
          title="Refresh Conversation"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={feed.reconnect}
        />
        <Action.Push title="All Sessions" icon={Icon.List} target={<SessionList />} />
        <Action.Push title="Connection Setup" icon={Icon.Gear} target={<Setup onConnected={feed.reconnect} />} />
        <Action.Push
          title="Session Status & Help"
          icon={Icon.Info}
          target={
            <Detail
              navigationTitle="Session Status & Help"
              markdown={`# ${safeMarkdown(session ? sessionStatus(session) : "Session unavailable")}\n\n${safeMarkdown(feed.error || session?.detail || "Sending is an explicit action. Busy Agents receive queued messages after the current turn.")}\n\nDrafts stay on this Mac and are never sent automatically. Unknown results must be checked in the original Agent before retrying. Images and links in Agent content are inert.`}
              metadata={
                <Detail.Metadata>
                  <Detail.Metadata.Label title="Bridge" text={feed.profileName} />
                  <Detail.Metadata.Label
                    title="Connection"
                    text={
                      feed.connection === "live"
                        ? "Connected"
                        : feed.connection === "connecting"
                          ? "Connecting"
                          : "Offline"
                    }
                  />
                  {session ? (
                    <>
                      <Detail.Metadata.Label title="Agent" text={session.adapter === "claude" ? "Claude" : "Codex"} />
                      <Detail.Metadata.Label title="Machine" text={session.machine} />
                      <Detail.Metadata.Label title="Project" text={session.cwd} />
                    </>
                  ) : null}
                </Detail.Metadata>
              }
            />
          }
        />
        {canAct && session?.capabilities.interrupt && ["busy", "waiting"].includes(session.status) ? (
          <Action
            title="Interrupt Agent…"
            icon={Icon.Stop}
            onAction={async () => {
              const client = feed.hub.current;
              if (
                client &&
                (await confirmAlert({
                  title: "Interrupt this agent?",
                  message: title(session),
                  primaryAction: { title: "Interrupt", style: Alert.ActionStyle.Destructive },
                }))
              ) {
                await run(
                  () => client.mutate(bindingId, "/interrupt", { generation: session.generation }),
                  "Interrupt submitted",
                );
              }
            }}
          />
        ) : null}
        {!connectionChanged && session && !session.revoked && !detached && !busy ? (
          <Action title="Unbind Session…" style={Action.Style.Destructive} icon={Icon.Trash} onAction={detach} />
        ) : null}
        <PreferencesAction />
      </>
    );
  }
  const unavailable =
    connectionChanged ||
    detached ||
    !session ||
    Boolean(feed.error) ||
    feed.connection === "offline" ||
    !knownOnline(session) ||
    Boolean(session?.uncertainMessageId);
  const stateText = connectionChanged
    ? "Bridge Connection Changed"
    : detached
      ? "Session Unbound"
      : feed.error || feed.connection === "offline"
        ? "Bridge Unavailable"
        : session
          ? sessionStatus(session)
          : "Session Unavailable";
  const hasText = Boolean(draft.text.trim());
  const actions = useMemo(commonActions, [
    hasText,
    draft.imageId,
    draft.ready,
    draft.uncertain,
    draft.issue,
    allMessages,
    session,
    busy,
    canSend,
    canAct,
    selectedMessage,
    generation,
    pendingReview,
    requests.active.length,
    feed.connection,
    feed.error,
    feed.profileName,
    identity,
    connectionChanged,
    detached,
    captureId,
  ]);
  const messageItems = useMemo(
    () =>
      allMessages.map((message, index) => {
        const state = messageStatus(message);
        const attention = message.state === "failed" || message.state === "unknown";
        const icon = {
          queued: Icon.Clock,
          submitted: Icon.Upload,
          accepted: Icon.CircleProgress50,
          completed: Icon.CheckCircle,
          failed: Icon.XMarkCircle,
          unknown: Icon.ExclamationMark,
        }[message.state];
        const color =
          message.state === "failed"
            ? Color.Red
            : message.state === "unknown"
              ? Color.Orange
              : message.state === "completed"
                ? Color.Green
                : Color.Blue;
        const role = message.role === "user" ? "You" : "Agent";
        const { time, markdown, title: summary } = display[index]!;
        return (
          <List.Item
            key={message.id}
            id={message.id}
            title={summary || "Empty message"}
            accessories={[
              {
                icon: { source: icon, tintColor: color },
                ...(attention ? { text: { value: state.label, color } } : {}),
                tooltip: `${role} · ${state.label} · ${time}\n${state.explanation}`,
              },
            ]}
            icon={message.role === "user" ? Icon.Person : Icon.Message}
            detail={<List.Item.Detail markdown={markdown} />}
            actions={
              <ActionPanel>
                {actions}
                <Action.Push
                  title="Message Details"
                  icon={Icon.Info}
                  target={
                    <Detail
                      navigationTitle="Message Details · Read Only"
                      markdown={`# Message Details\n\n${role} · ${safeMarkdown(state.label)}\n\n${safeMarkdown(time)}\n\n${safeMarkdown(state.explanation)}${message.detail ? `\n\n## Diagnostics\n\n${literal(message.detail)}` : ""}`}
                    />
                  }
                />
                <Action.CopyToClipboard
                  title="Copy Selected Message"
                  content={message.text}
                  shortcut={{ modifiers: ["cmd"], key: "c" }}
                />
              </ActionPanel>
            }
          />
        );
      }),
    [allMessages, display, actions],
  );
  return (
    <List
      navigationTitle={session ? `${title(session)} · ${project(session)}` : "Argo Conversation"}
      isLoading={feed.loading || busy}
      selectedItemId={
        currentSelection.selectedItemId === "empty" && unavailable
          ? "connection-status"
          : currentSelection.selectedItemId
      }
      onSelectionChange={(id) => {
        if (id && id !== currentSelection.selectedItemId) navigation.current++;
        setSelection((previous) => conversationSelection(previous, { type: "select", id }));
      }}
      filtering={false}
      isShowingDetail
      searchText={draft.text}
      searchBarAccessory={
        draft.imageId && !busy && !draft.uncertain ? (
          <ImageAccessory imageId={draft.imageId} changeImage={draft.changeImage} />
        ) : undefined
      }
      onSearchTextChange={(text) => {
        if (draft.ready) draft.change(text);
      }}
      searchBarPlaceholder={
        progress ??
        (draft.issue
          ? "Draft not saved · Check storage"
          : draft.uncertain
            ? "Previous delivery unknown · Check before retrying"
            : feed.loading || feed.connection === "connecting"
              ? "Connecting · Draft stays local"
              : !draft.ready
                ? "Restoring local draft…"
                : composer.hint)
      }
      actions={<ActionPanel>{actions}</ActionPanel>}
    >
      <List.EmptyView
        title="Loading Conversation"
        description="Restoring your local draft and the latest Agent reply…"
        icon={Icon.Message}
      />
      {draft.issue || (draft.uncertain && !busy) ? (
        <List.Item
          id="delivery-check"
          title={draft.issue ? "Draft Storage Needs Attention" : "Check Previous Delivery"}
          subtitle={draft.issue || "Review the original message before retrying"}
          icon={Icon.Warning}
          detail={
            <List.Item.Detail
              markdown={
                draft.issue
                  ? safeMarkdown(draft.issue)
                  : "Check the original Agent. An explicit retry uses the same message ID and original attachment.\n\n" +
                    literal(draft.uncertain?.text ?? "")
              }
            />
          }
          actions={
            <ActionPanel>
              <Action title="Check Latest Status" icon={Icon.ArrowClockwise} onAction={checkDelivery} />
              {draft.uncertain && canSend ? (
                <Action
                  title="Retry Original Message…"
                  onAction={async () => {
                    const prior = draft.uncertain!;
                    if (
                      await confirmAlert({
                        title: "Retry the original message?",
                        message: "Argo will use the original ID, text and attachment. Your newer edits are kept.",
                        primaryAction: { title: "Retry Original Message" },
                      })
                    )
                      await latestSend.current(prior.text, prior.generation, prior.imageId);
                  }}
                />
              ) : null}
              {actions}
            </ActionPanel>
          }
        />
      ) : null}
      {unavailable && !feed.loading ? (
        <List.Item
          id="connection-status"
          title={stateText}
          subtitle={feed.connection === "offline" ? "Draft kept" : "Your draft is kept on this Mac"}
          icon={{ source: Icon.Warning, tintColor: Color.Orange }}
          detail={
            <List.Item.Detail
              markdown={`## ${safeMarkdown(stateText)}\n\n${safeMarkdown(connectionChanged ? "Open All Sessions to choose a session on the current bridge. This view keeps the original bridge’s draft and cannot send to a different connection." : feed.error || sendUnavailable(session, feed.connection === "live") || session?.detail || "Reconnect or choose another session.")}`}
            />
          }
          actions={<ActionPanel>{actions}</ActionPanel>}
        />
      ) : null}
      {!feed.loading && !unavailable && !allMessages.length && !snapshot?.interactions.length && !historyCount ? (
        <List.Item
          id="empty"
          title="Start a Conversation"
          subtitle="Compose a message to your existing Agent"
          icon={Icon.Message}
          detail={
            <List.Item.Detail
              markdown={
                "## Your Agent replies appear here\n\nPress **⌘N** to compose a message, or type a short draft in the search bar. Sending is always explicit; reconnecting never sends a draft."
              }
            />
          }
          actions={<ActionPanel>{actions}</ActionPanel>}
        />
      ) : null}
      {requests.active.map((request) => {
        const bridgeNow = feed.hub.current?.now();
        const pending = request.state === "pending" && (bridgeNow === undefined || request.expiresAt > bridgeNow);
        const supported =
          request.kind === "approval" ? session?.capabilities.approvals : session?.capabilities.questions;
        return (
          <List.Item
            key={request.requestId}
            id={`request:${request.requestId}`}
            title={`${request.kind === "approval" ? "Approval" : "Question"}: ${request.title}`}
            subtitle={
              pending
                ? `Pending · Expires ${new Date(request.expiresAt).toLocaleTimeString()}`
                : request.state === "pending"
                  ? "expired"
                  : request.state
            }
            icon={request.kind === "approval" ? Icon.Shield : Icon.QuestionMarkCircle}
            detail={
              <List.Item.Detail
                markdown={`# ${safeMarkdown(request.title)}\n\n${interactionMarkdown(request)}\n\nState: ${pending ? "pending" : request.state === "pending" ? "expired" : request.state}`}
              />
            }
            actions={
              <ActionPanel>
                {canAct && pending && supported ? (
                  <Action.Push
                    title={request.kind === "approval" ? "Review Approval" : "Answer Questions"}
                    target={
                      <InteractionReview
                        request={request}
                        bindingId={bindingId}
                        profileId={profileId}
                        connectionKey={identity}
                        generation={session!.generation}
                      />
                    }
                  />
                ) : null}
                <OriginalParametersAction request={request} />
                {actions}
              </ActionPanel>
            }
          />
        );
      })}
      <List.Section
        title="Conversation"
        subtitle={
          progress ??
          (feed.connection === "offline" || feed.error
            ? "Offline · Last synced"
            : feed.connection === "connecting"
              ? "Connecting…"
              : newer
                ? "New reply · ⌘J"
                : session
                  ? sessionStatus(session) + " · Latest first"
                  : "Latest first")
        }
      >
        {messageItems}
      </List.Section>
      {historyCount ? (
        <List.Item
          id="request-history"
          title="Approval & Question History"
          subtitle={`${historyCount} completed or expired`}
          icon={Icon.Clock}
          detail={
            <List.Item.Detail markdown="Completed and expired requests are kept in a separate read-only history, 20 at a time. Pending and submitted requests stay above the conversation." />
          }
          actions={
            <ActionPanel>
              <Action.Push
                title="View Request History"
                icon={Icon.Clock}
                target={<RequestHistory bindingId={bindingId} profileId={profileId} connectionKey={identity} />}
              />
              {actions}
            </ActionPanel>
          }
        />
      ) : null}
      {(more ?? snapshot?.hasMore) && allMessages.length ? (
        <List.Item
          id="older"
          title="Load Earlier Messages"
          icon={Icon.Clock}
          detail={
            <List.Item.Detail markdown="The hub returns the latest 200 messages by default. Load an earlier page explicitly." />
          }
          actions={
            <ActionPanel>
              <Action title="Load Earlier Messages" icon={Icon.Clock} onAction={loadOlder} />
              {actions}
            </ActionPanel>
          }
        />
      ) : null}
    </List>
  );
}

export function SessionCommand({
  bindingId,
  profileId,
  connectionKey: expectedKey,
  recent = true,
  captureId,
}: Context) {
  const [target, setTarget] = useState<SessionTarget>();
  const [loading, setLoading] = useState(Boolean(recent || bindingId));
  const [notice, setNotice] = useState<string>();
  const { configPath, portStart, portEnd } = getPreferenceValues<Preferences>();
  useEffect(() => {
    if (!recent && !bindingId) return;
    let active = true;
    setLoading(true);
    setTarget(undefined);
    void (async () => {
      try {
        if (bindingId && !profileId) {
          setNotice("Session Link Has No Bridge — Choose the Intended Session Below");
          return;
        }
        const capture = captureId ? await getCapture(captureId) : undefined;
        const raw = !captureId && !bindingId ? await LocalStorage.getItem<string>(LAST_CONVERSATION_KEY) : undefined;
        if (!active) return;
        const reference = capture ? capture.target : raw ? parseSessionTarget(raw) : undefined;
        if (captureId && !reference) {
          setNotice("Screenshot Kept — Choose a Session to Add Your Comment");
          return;
        }
        // The destination owns validation. Mount the pinned draft immediately;
        // no throwaway connection or session-list round trip on the common path.
        if (reference) {
          setTarget(reference);
          return;
        }
        if (bindingId && profileId && expectedKey) {
          setTarget({ bindingId, profileId, connectionKey: expectedKey });
          return;
        }
        const { connectionKey, profile } = await loadConnection(
          LocalStorage,
          configPath,
          profileId,
          portRange(portStart, portEnd),
        );
        if (!active) return;
        const id = bindingId ?? (await LocalStorage.getItem<string>(recentKey(connectionKey)));
        if (!active) return;
        if (!id) {
          setNotice("No Recent Session — Choose One Below");
          return;
        }
        setTarget({ bindingId: id, profileId: profile.id, connectionKey });
      } catch {
        if (active) setNotice("Choose a Session Below — Reconnect a Source if Needed");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [bindingId, profileId, expectedKey, recent, captureId, configPath, portStart, portEnd]);
  const unavailable = (reason: string) => {
    setNotice(reason);
    setTarget(undefined);
  };
  if (loading) return <List isLoading navigationTitle="Argo · Recent Session" />;
  return target ? (
    "kind" in target ? (
      <HerdrSession
        key={hcTargetKey(target)}
        target={target}
        captureId={captureId}
        onUnavailable={unavailable}
        onAllSessions={() => setTarget(undefined)}
      />
    ) : (
      <Conversation
        key={`${target.profileId}:${target.connectionKey}:${target.bindingId}`}
        {...target}
        onUnavailable={unavailable}
        captureId={captureId}
      />
    )
  ) : (
    <SessionList notice={notice} captureId={captureId} />
  );
}

export default function Sessions(props: LaunchProps<{ launchContext: Context }>) {
  return <SessionCommand {...props.launchContext} recent={false} />;
}
