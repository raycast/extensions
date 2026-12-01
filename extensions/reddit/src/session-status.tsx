import { useEffect, useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Form,
  Icon,
  List,
  Toast,
  confirmAlert,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import { getRedditClient } from "./lib/client";
import { dedupeCookies, hasUsableAuthCookies, parseCookiesAny } from "./lib/cookies";
import {
  buildKeyValueTable,
  escapeMarkdownText,
  formatDuration,
  formatShortDate,
  getErrorMessage,
  modShortcut,
} from "./lib/format";
import { clearLocalSessionBundle, saveLocalSessionBundle, subscribeSessionChanges } from "./lib/session-store";
import type { CookieSource, RedditSessionStatus, StoredCookie } from "./lib/types";

interface SessionCookiesFormValues {
  cookiesInput: string;
  redditSession: string;
  tokenV2: string;
  verifyNow: boolean;
}

function formatSourceLabel(source: CookieSource): string {
  switch (source) {
    case "local_storage":
      return "Encrypted LocalStorage";
    case "preference":
      return "Extension Preferences";
    case "cookie_file":
      return "Cookie File";
    default:
      return "None (Anonymous Mode)";
  }
}

function SessionCookiesForm({ onSaved }: { onSaved: () => void }) {
  const { pop } = useNavigation();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const { handleSubmit, itemProps } = useForm<SessionCookiesFormValues>({
    initialValues: {
      cookiesInput: "",
      redditSession: "",
      tokenV2: "",
      verifyNow: true,
    },
    onSubmit: async (values) => {
      if (submittingRef.current) return;
      submittingRef.current = true;
      setIsSubmitting(true);

      const toast = await showToast({ style: Toast.Style.Animated, title: "Saving session cookies..." });
      try {
        const collected: StoredCookie[] = [];

        if (values.cookiesInput.trim()) {
          collected.push(...parseCookiesAny(values.cookiesInput));
        }
        if (values.redditSession.trim()) {
          collected.push({
            name: "reddit_session",
            value: values.redditSession.trim(),
            domain: ".reddit.com",
            path: "/",
            secure: true,
            httpOnly: true,
          });
        }
        if (values.tokenV2.trim()) {
          const cleanToken = values.tokenV2.trim().replace(/^bearer\s+/i, "");
          collected.push({
            name: "token_v2",
            value: cleanToken,
            domain: ".reddit.com",
            path: "/",
            secure: true,
            httpOnly: true,
          });
        }

        const deduped = dedupeCookies(collected);
        if (deduped.length === 0) {
          throw new Error(
            "No valid Reddit cookies found. Paste a Cookie header, Cookie-Editor JSON, Netscape cookies.txt, or enter reddit_session / token_v2.",
          );
        }
        if (!hasUsableAuthCookies(deduped)) {
          throw new Error(
            "Parsed cookies did not include an active reddit_session or logged-in token_v2. Copy fresh cookies while signed in to reddit.com.",
          );
        }

        await saveLocalSessionBundle(deduped);
        const client = getRedditClient();
        client.resetInMemoryState();

        if (values.verifyNow) {
          toast.title = "Verifying session with Reddit...";
          const verified = await client.getSessionStatus({ verify: true });
          if (verified.authenticated && verified.username) {
            toast.style = Toast.Style.Success;
            toast.title = `Signed in as u/${verified.username}`;
          } else {
            toast.style = Toast.Style.Failure;
            toast.title = "Cookies saved, but verification failed";
            toast.message = verified.verificationError || "Check that your cookies are not expired.";
          }
        } else {
          toast.style = Toast.Style.Success;
          toast.title = `Saved ${deduped.length} encrypted cookie${deduped.length === 1 ? "" : "s"}`;
        }

        onSaved();
        pop();
      } catch (err) {
        await showFailureToast(err, { title: "Failed to save session cookies" });
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    validation: {
      cookiesInput: (value) => {
        // Validation runs per field; cross-field check happens cleanly on submit
        if (value && value.length > 512_000) {
          return "Input is too large (max 512 KB).";
        }
      },
    },
  });

  return (
    <Form
      navigationTitle="Save Session Cookies"
      isLoading={isSubmitting}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Session Cookies" icon={Icon.Key} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description
        title="Encrypted Storage"
        text="Cookies are saved in Raycast's encrypted LocalStorage (never in plaintext cache). Export from any desktop browser (Chrome, Edge, Brave, Arc, Opera, Vivaldi, Safari, Firefox, Zen, Floorp, LibreWolf)."
      />
      <Form.TextArea
        {...itemProps.cookiesInput}
        title="Cookie Header / JSON / cookies.txt"
        placeholder="Cookie: reddit_session=...; token_v2=...  OR  Cookie-Editor JSON  OR  Netscape cookies.txt"
        info="Paste a raw Cookie header (from DevTools Network tab), Cookie-Editor JSON array, key-value JSON object, Netscape cookies.txt, or a bare token."
      />
      <Form.Separator />
      <Form.PasswordField
        {...itemProps.redditSession}
        title="reddit_session (Optional)"
        placeholder="Paste reddit_session cookie value directly"
        info="Long-lived session cookie (~180 days). Automatically refreshes token_v2 every 24h."
      />
      <Form.PasswordField
        {...itemProps.tokenV2}
        title="token_v2 (Optional)"
        placeholder="Paste token_v2 JWT value directly"
        info="Short-lived OAuth Bearer JWT (~24h). Optional when reddit_session is provided."
      />
      <Form.Checkbox
        {...itemProps.verifyNow}
        label="Verify session live with Reddit after saving"
        title="Verification"
      />
    </Form>
  );
}

function buildOverviewMarkdown(status: RedditSessionStatus): string {
  const blocks: string[] = [];
  blocks.push(status.authenticated ? "## Active Authenticated Session" : "## Anonymous Browsing Mode");

  if (status.warning) {
    blocks.push(`> **Configuration Notice:** ${escapeMarkdownText(status.warning)}`);
  }
  if (status.verificationError) {
    blocks.push(`> **Verification Error:** ${escapeMarkdownText(status.verificationError)}`);
  }

  const rows: Array<[string, string]> = [
    ["Mode", status.authenticated ? "Authenticated" : "Anonymous (Public Read-Only)"],
    ["Credential Source", formatSourceLabel(status.source)],
    ["Live Verified", status.verified ? (status.authenticated ? "Yes" : "Failed / Not Signed In") : "Not verified yet"],
    ["Username", status.username ? `u/${escapeMarkdownText(status.username)}` : "Unknown (run Live Verify)"],
    ["User ID", status.userId || "Unknown"],
    ["Loaded Cookies", String(status.cookieCount)],
  ];

  if (status.totalKarma !== undefined) {
    rows.push([
      "Karma",
      `${status.totalKarma.toLocaleString("en-US")} total (${(status.postKarma ?? 0).toLocaleString("en-US")} post / ${(status.commentKarma ?? 0).toLocaleString("en-US")} comment)`,
    ]);
  }
  if (status.accountCreatedAt) {
    rows.push(["Account Created", formatShortDate(status.accountCreatedAt)]);
  }
  if (status.inboxCount !== undefined) {
    rows.push(["Unread Inbox", String(status.inboxCount)]);
  }

  blocks.push(buildKeyValueTable(rows, "Field", "Status"));
  return blocks.join("\n\n");
}

function buildTokenDetailsMarkdown(status: RedditSessionStatus): string {
  const tokenValidity = !status.hasTokenV2
    ? "Not present"
    : status.tokenV2Expired
      ? "Expired (auto-refreshes when reddit_session is present)"
      : status.tokenV2ExpiresInSec !== undefined
        ? `Valid (${formatDuration(status.tokenV2ExpiresInSec)} remaining)`
        : "Present";

  const sessionValidity = !status.hasRedditSession
    ? "Not present"
    : status.redditSessionExpired
      ? "Expired (export fresh cookies from your browser)"
      : status.redditSessionExpiresInSec !== undefined
        ? `Valid (${formatDuration(status.redditSessionExpiresInSec)} remaining)`
        : `Present (${status.redditSessionFormat || "cookie"})`;

  const rows: Array<[string, string]> = [
    ["token_v2 (Bearer JWT)", tokenValidity],
    ["token_v2 Expiry", status.tokenV2ExpiresAt ? formatShortDate(status.tokenV2ExpiresAt) : "N/A"],
    ["token_v2 Scopes", status.tokenV2ScopesCount !== undefined ? String(status.tokenV2ScopesCount) : "N/A"],
    ["reddit_session", sessionValidity],
    ["reddit_session Expiry", status.redditSessionExpiresAt ? formatShortDate(status.redditSessionExpiresAt) : "N/A"],
    ["Classic Modhash", status.hasModhash ? "Cached in memory" : "Not needed (OAuth active)"],
  ];

  if (status.rateLimits.bucket1) {
    rows.push([
      "Rate Limit (Bucket 1)",
      `${status.rateLimits.bucket1.remaining} left · resets in ${status.rateLimits.bucket1.resetSec}s`,
    ]);
  }
  if (status.rateLimits.bucket2) {
    rows.push([
      "Rate Limit (Bucket 2)",
      `${status.rateLimits.bucket2.remaining} left · resets in ${status.rateLimits.bucket2.resetSec}s`,
    ]);
  }

  return (
    "## Local Token & Cookie Inspection\n\n" +
    "Token expiry and scopes are decoded locally with zero network calls. Raw secret values are never displayed or stored in plaintext cache.\n\n" +
    buildKeyValueTable(rows, "Credential", "Inspection")
  );
}

function buildBrowserGuideMarkdown(): string {
  const rows: Array<[string, string]> = [
    [
      "1. DevTools Cookie Header (Any Browser)",
      "Sign in to reddit.com in Chrome, Edge, Brave, Arc, Opera, Vivaldi, Safari, Firefox, Zen, Floorp, or LibreWolf. Open DevTools -> Network, click any reddit.com request, copy the full Request Header `Cookie:` value, and paste it in Save Session Cookies.",
    ],
    [
      "2. Cookie-Editor JSON (Any Browser)",
      "Install Cookie-Editor on your browser, open reddit.com, click Export -> JSON, and paste the JSON array directly into Save Session Cookies or Extension Preferences.",
    ],
    [
      "3. Netscape cookies.txt File",
      "Export reddit.com cookies in Netscape `cookies.txt` format and either paste the text in Save Session Cookies or select the file under Cookie File Path in Extension Preferences.",
    ],
    [
      "4. Optional Custom User-Agent",
      "If Reddit rejects requests on your network, copy `navigator.userAgent` from your browser's DevTools Console into the Custom User-Agent extension preference.",
    ],
  ];

  return (
    "## Export Cookies From Any Desktop Browser\n\n" +
    "Public feeds, search, post threads, and user profiles work anonymously when Reddit allows unauthenticated access on your network. Sign in with browser cookies for Home feed, Inbox, Saved, Upvoted, Subscriptions, voting, and replies.\n\n" +
    buildKeyValueTable(rows, "Method", "Steps")
  );
}

export default function SessionStatusCommand() {
  const [sessionEpoch, setSessionEpoch] = useState(0);
  const [verifiedSnapshot, setVerifiedSnapshot] = useState<RedditSessionStatus | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const abortable = useRef<AbortController | undefined>(undefined);

  useEffect(() => {
    return subscribeSessionChanges(() => {
      setVerifiedSnapshot(null);
      setSessionEpoch((prev) => prev + 1);
    });
  }, []);

  // Zero-network local inspection on initial open
  const {
    data: localStatus,
    isLoading,
    error,
    revalidate,
  } = usePromise(
    async (_epoch: number) => {
      void _epoch;
      return getRedditClient().getSessionStatus({ verify: false, signal: abortable.current?.signal });
    },
    [sessionEpoch],
    {
      abortable,
      failureToastOptions: { title: "Failed to inspect Reddit session" },
    },
  );

  const status = verifiedSnapshot ?? localStatus;

  async function handleVerifyLive() {
    if (isBusy) return;
    setIsBusy(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Verifying session with Reddit..." });
    try {
      const live = await getRedditClient().getSessionStatus({ verify: true });
      setVerifiedSnapshot(live);
      if (live.authenticated) {
        toast.style = Toast.Style.Success;
        toast.title = live.username ? `Verified as u/${live.username}` : "Session verified";
      } else {
        toast.style = Toast.Style.Failure;
        toast.title = "Not authenticated";
        toast.message = live.verificationError || "No active Reddit session cookies found.";
      }
    } catch (err) {
      await showFailureToast(err, { title: "Verification failed" });
    } finally {
      setIsBusy(false);
    }
  }

  async function handleForceRefreshToken() {
    if (isBusy) return;
    setIsBusy(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Refreshing token_v2..." });
    try {
      const res = await getRedditClient().refreshToken(true);
      const updated = await getRedditClient().getSessionStatus({ verify: false });
      setVerifiedSnapshot(updated);
      toast.style = Toast.Style.Success;
      toast.title = res.refreshed ? "Access token refreshed" : "Access token is already fresh";
    } catch (err) {
      await showFailureToast(err, { title: "Failed to refresh token_v2" });
    } finally {
      setIsBusy(false);
    }
  }

  async function handleClearCache() {
    getRedditClient().clearAllCaches();
    setVerifiedSnapshot(null);
    await showToast({ style: Toast.Style.Success, title: "Cleared Reddit cache" });
    void revalidate();
  }

  async function handleClearLocalSession() {
    const confirmed = await confirmAlert({
      title: "Clear Saved Local Session?",
      message:
        "This removes cookies saved in Raycast's encrypted LocalStorage. Cookies configured in Extension Preferences or a Cookie File remain untouched.",
      primaryAction: { title: "Clear Session", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;

    await clearLocalSessionBundle();
    getRedditClient().resetInMemoryState();
    setVerifiedSnapshot(null);
    await showToast({ style: Toast.Style.Success, title: "Saved session cleared" });
    void revalidate();
  }

  const refreshAll = () => {
    setVerifiedSnapshot(null);
    getRedditClient().resetInMemoryState();
    setSessionEpoch((prev) => prev + 1);
    void revalidate();
  };

  return (
    <List
      isLoading={isLoading || isBusy}
      isShowingDetail={Boolean(status)}
      searchBarPlaceholder="Inspect session status and controls..."
    >
      {error && !status ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Inspect Session"
          description={getErrorMessage(error)}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={refreshAll} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : status ? (
        <>
          <List.Section title="Session Status" subtitle={formatSourceLabel(status.source)}>
            <List.Item
              key="overview"
              icon={
                status.authenticated
                  ? { source: Icon.CheckCircle, tintColor: Color.Green }
                  : { source: Icon.PersonCircle, tintColor: Color.SecondaryText }
              }
              title={status.authenticated ? (status.username ? `u/${status.username}` : "Signed In") : "Anonymous Mode"}
              subtitle={
                status.verified
                  ? status.authenticated
                    ? "Verified Live"
                    : "Verification Failed"
                  : status.authenticated
                    ? "Local Check OK"
                    : "Public Read-Only"
              }
              accessories={[
                {
                  tag: {
                    value: status.authenticated ? "Active" : "Anonymous",
                    color: status.authenticated ? Color.Green : Color.SecondaryText,
                  },
                },
              ]}
              detail={<List.Item.Detail markdown={buildOverviewMarkdown(status)} />}
              actions={
                <ActionPanel>
                  <Action title="Verify Session Live" icon={Icon.CheckRosette} onAction={handleVerifyLive} />
                  <Action.Push
                    title="Save or Update Session Cookies"
                    icon={Icon.Key}
                    target={<SessionCookiesForm onSaved={refreshAll} />}
                  />
                  <ActionPanel.Section title="Token & Cache">
                    {status.hasRedditSession ? (
                      <Action
                        title="Refresh Access Token"
                        icon={Icon.ArrowClockwise}
                        shortcut={modShortcut(["shift"], "r")}
                        onAction={handleForceRefreshToken}
                      />
                    ) : null}
                    <Action
                      title="Clear Cache"
                      icon={Icon.Trash}
                      shortcut={modShortcut(["shift"], "k")}
                      onAction={handleClearCache}
                    />
                    {status.username ? (
                      <Action.OpenInBrowser
                        title="Open Profile in Browser"
                        url={`https://www.reddit.com/user/${status.username}`}
                      />
                    ) : null}
                    <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                  </ActionPanel.Section>
                  {status.source === "local_storage" ? (
                    <ActionPanel.Section title="Danger Zone">
                      <Action
                        title="Clear Saved Session"
                        icon={Icon.XMarkCircle}
                        style={Action.Style.Destructive}
                        shortcut={modShortcut(["shift"], "backspace")}
                        onAction={handleClearLocalSession}
                      />
                    </ActionPanel.Section>
                  ) : null}
                </ActionPanel>
              }
            />

            <List.Item
              key="tokens"
              icon={Icon.Lock}
              title="Token & Cookie Inspection"
              subtitle={
                status.hasTokenV2 && status.tokenV2ExpiresInSec !== undefined
                  ? status.tokenV2Expired
                    ? "token_v2 expired"
                    : `token_v2 · ${formatDuration(status.tokenV2ExpiresInSec)} left`
                  : status.hasRedditSession
                    ? "reddit_session loaded"
                    : "No credentials loaded"
              }
              detail={<List.Item.Detail markdown={buildTokenDetailsMarkdown(status)} />}
              actions={
                <ActionPanel>
                  <Action title="Verify Session Live" icon={Icon.CheckRosette} onAction={handleVerifyLive} />
                  <Action.Push
                    title="Save or Update Session Cookies"
                    icon={Icon.Key}
                    target={<SessionCookiesForm onSaved={refreshAll} />}
                  />
                  {status.hasRedditSession ? (
                    <Action
                      title="Refresh Access Token"
                      icon={Icon.ArrowClockwise}
                      shortcut={modShortcut(["shift"], "r")}
                      onAction={handleForceRefreshToken}
                    />
                  ) : null}
                  <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                </ActionPanel>
              }
            />
          </List.Section>

          <List.Section title="Manage Session">
            <List.Item
              key="save-cookies"
              icon={Icon.Key}
              title="Save or Update Session Cookies"
              subtitle="Store encrypted cookies in Raycast LocalStorage"
              detail={<List.Item.Detail markdown={buildBrowserGuideMarkdown()} />}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Open Cookie Manager Form"
                    icon={Icon.Key}
                    target={<SessionCookiesForm onSaved={refreshAll} />}
                  />
                  <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                </ActionPanel>
              }
            />

            <List.Item
              key="verify-live"
              icon={Icon.CheckRosette}
              title="Verify Session Live"
              subtitle="Test authentication against Reddit (/api/v1/me)"
              detail={<List.Item.Detail markdown={buildOverviewMarkdown(status)} />}
              actions={
                <ActionPanel>
                  <Action title="Verify Session Live" icon={Icon.CheckRosette} onAction={handleVerifyLive} />
                  <Action.Push
                    title="Save or Update Session Cookies"
                    icon={Icon.Key}
                    target={<SessionCookiesForm onSaved={refreshAll} />}
                  />
                </ActionPanel>
              }
            />

            <List.Item
              key="clear-cache"
              icon={Icon.ArrowClockwise}
              title="Clear Cached Public Data"
              subtitle="Purge public subreddit snapshots and in-memory profile cache"
              detail={<List.Item.Detail markdown={buildTokenDetailsMarkdown(status)} />}
              actions={
                <ActionPanel>
                  <Action title="Clear Cache" icon={Icon.ArrowClockwise} onAction={handleClearCache} />
                  <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                </ActionPanel>
              }
            />

            {status.source === "local_storage" ? (
              <List.Item
                key="clear-session"
                icon={{ source: Icon.XMarkCircle, tintColor: Color.Red }}
                title="Clear Saved Local Session"
                subtitle="Sign out and delete encrypted LocalStorage cookies"
                detail={<List.Item.Detail markdown={buildOverviewMarkdown(status)} />}
                actions={
                  <ActionPanel>
                    <Action title="Verify Session Live" icon={Icon.CheckRosette} onAction={handleVerifyLive} />
                    <Action.Push
                      title="Update Session Cookies"
                      icon={Icon.Key}
                      target={<SessionCookiesForm onSaved={refreshAll} />}
                    />
                    <ActionPanel.Section title="Danger Zone">
                      <Action
                        title="Clear Saved Session"
                        icon={Icon.XMarkCircle}
                        style={Action.Style.Destructive}
                        shortcut={modShortcut(["shift"], "backspace")}
                        onAction={handleClearLocalSession}
                      />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            ) : null}
          </List.Section>
        </>
      ) : null}
    </List>
  );
}
