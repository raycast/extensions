import {
  Action,
  ActionPanel,
  Alert,
  Detail,
  Icon,
  Keyboard,
  Toast,
  confirmAlert,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import {
  buildKeyValueTable,
  escapeMarkdownText,
  formatDuration,
  formatScore,
  formatShortDate,
  modShortcut,
} from "./oauth/format";
import {
  REDDIT_REDIRECT_URI,
  authorizeWithReddit,
  refreshRedditAccessToken,
  signOutFromReddit,
  subscribeAuthChanges,
} from "./oauth/redditAuth";
import { getRedditOAuthClient } from "./oauth/redditOAuthClient";
import type { RedditOAuthStatus } from "./oauth/types";
import { clearCache } from "./util/searchCache";

const REDDIT_APPS_URL = "https://www.reddit.com/prefs/apps";

function buildAccountMarkdown(status: RedditOAuthStatus | undefined): string {
  if (!status) {
    return "Inspecting local Reddit OAuth2 status\u2026";
  }

  const parts: string[] = [];
  parts.push("# Reddit Account");

  const rows: Array<[string, string]> = [
    ["Status", status.signedIn ? "Signed In (Official Reddit OAuth2)" : "Signed Out (Public Atom RSS Fallback)"],
    ["OAuth Client ID", status.hasClientId ? "Configured in Preferences" : "Not Configured"],
  ];

  if (status.signedIn) {
    if (status.username) {
      rows.push(["Account", `u/${escapeMarkdownText(status.username)}`]);
    }
    if (status.totalKarma !== undefined) {
      const breakdown =
        status.postKarma !== undefined && status.commentKarma !== undefined
          ? ` (${formatScore(status.postKarma)} post \u00b7 ${formatScore(status.commentKarma)} comment)`
          : "";
      rows.push(["Karma", `${formatScore(status.totalKarma)}${breakdown}`]);
    }
    if (status.accountCreatedAt) {
      rows.push(["Account Created", formatShortDate(status.accountCreatedAt)]);
    }
    if (status.inboxCount !== undefined) {
      rows.push(["Unread Inbox", String(status.inboxCount)]);
    }
    if (status.hasVerifiedEmail !== undefined) {
      rows.push(["Verified Email", status.hasVerifiedEmail ? "Yes" : "No"]);
    }
    rows.push([
      "Access Token",
      status.isExpired
        ? "Expired (will refresh automatically)"
        : status.expiresInSec !== undefined
          ? `Valid (${formatDuration(status.expiresInSec)} remaining)`
          : "Valid",
    ]);
    rows.push(["Refresh Token", status.hasRefreshToken ? "Stored in Raycast Keychain (Permanent)" : "Not Stored"]);
    if (status.scopes.length > 0) {
      rows.push(["Granted Scopes", `\`${status.scopes.join(" ")}\``]);
    }
    if (status.rateLimit) {
      rows.push([
        "API Rate Limit",
        `${Math.round(status.rateLimit.remaining)} remaining (${Math.round(status.rateLimit.used)} used, resets in ${Math.round(status.rateLimit.resetSec)}s)`,
      ]);
    }
    rows.push([
      "Verification",
      status.verified ? (status.verificationError ? "Failed" : "Verified Live") : "Local Inspection Only",
    ]);
  }

  parts.push(buildKeyValueTable(rows, "Session", "Details"));

  if (status.verificationError) {
    parts.push(`> **Verification Warning:** ${escapeMarkdownText(status.verificationError)}`);
  }

  if (!status.signedIn) {
    parts.push("## Official Reddit OAuth2 Setup");
    parts.push(
      [
        "1. Open [reddit.com/prefs/apps](https://www.reddit.com/prefs/apps) and click **create another app**.",
        "2. Select **installed app** (no client secret is required).",
        `3. Set **redirect uri** to \`${REDDIT_REDIRECT_URI}\`.`,
        "4. Copy the generated Client ID (shown directly underneath **installed app**) into **Extension Preferences** under **Reddit OAuth Client ID**.",
        "5. Run **Sign In with Reddit** from the action menu.",
      ].join("\n"),
    );
    parts.push(
      buildKeyValueTable(
        [
          ["App Type", "installed app"],
          ["Redirect URI", `\`${REDDIT_REDIRECT_URI}\``],
          ["Token Storage", "Raycast encrypted OAuth keychain only"],
          [
            "Without Sign-In",
            "Search Reddit, Search Subreddits, Browse Feed (Popular/All/public subreddits), and Thread Reader still work via Reddit's public Atom RSS feed.",
          ],
        ],
        "Configuration",
        "Value",
      ),
    );
  } else {
    parts.push("## Privacy & Security");
    parts.push(
      buildKeyValueTable(
        [
          ["Authentication", "Official Reddit OAuth2 Installed App (via Raycast OAuth)"],
          ["Token Storage", "Raycast encrypted OAuth token store (never written to plaintext Cache)"],
          ["Sign Out", "Revokes the token with Reddit and removes local Raycast tokens"],
        ],
        "Property",
        "Details",
      ),
    );
  }

  return parts.join("\n\n");
}

export default function AccountCommand() {
  const [shouldVerify, setShouldVerify] = useState(false);
  const [verifyTick, setVerifyTick] = useState(0);
  const [authVersion, setAuthVersion] = useState(0);
  const [isBusy, setIsBusy] = useState(false);
  const accountAbortRef = useRef<AbortController | undefined>(undefined);

  useEffect(() => {
    return subscribeAuthChanges(() => {
      setAuthVersion((v) => v + 1);
    });
  }, []);

  const {
    data: status,
    isLoading,
    revalidate,
  } = usePromise(
    async (verify: boolean, tick: number, auth: number) => {
      void tick;
      void auth;
      return getRedditOAuthClient().getAccountStatus({
        verify,
        signal: accountAbortRef.current?.signal,
      });
    },
    [shouldVerify, verifyTick, authVersion],
    {
      abortable: accountAbortRef,
      failureToastOptions: {
        title: "Failed to Inspect Reddit Account",
      },
    },
  );

  const handleSignIn = async () => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Authorizing with Reddit..." });
      await authorizeWithReddit();
      toast.style = Toast.Style.Success;
      toast.title = "Signed In to Reddit";
      setShouldVerify(true);
      setVerifyTick((t) => t + 1);
    } catch (err) {
      await showFailureToast(err, { title: "Reddit Sign-In Failed" });
    } finally {
      setIsBusy(false);
    }
  };

  const handleVerifyLive = () => {
    setShouldVerify(true);
    setVerifyTick((t) => t + 1);
  };

  const handleRefreshToken = async () => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Refreshing Access Token..." });
      await refreshRedditAccessToken();
      toast.style = Toast.Style.Success;
      toast.title = "Access Token Refreshed";
      setShouldVerify(true);
      setVerifyTick((t) => t + 1);
    } catch (err) {
      await showFailureToast(err, { title: "Failed to Refresh Token" });
    } finally {
      setIsBusy(false);
    }
  };

  const handleClearPublicCache = async () => {
    clearCache();
    getRedditOAuthClient().resetMemoryCache();
    await showToast({ style: Toast.Style.Success, title: "Public RSS Cache Cleared" });
  };

  const handleSignOut = async () => {
    if (isBusy) return;
    const confirmed = await confirmAlert({
      title: "Sign Out of Reddit?",
      message:
        "Your Reddit OAuth token will be revoked and removed from Raycast. Public Atom RSS browsing will still work.",
      primaryAction: {
        title: "Sign Out",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    setIsBusy(true);
    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Signing Out..." });
      await signOutFromReddit();
      getRedditOAuthClient().resetMemoryCache();
      setShouldVerify(false);
      toast.style = Toast.Style.Success;
      toast.title = "Signed Out of Reddit";
    } catch (err) {
      await showFailureToast(err, { title: "Sign-Out Failed" });
    } finally {
      setIsBusy(false);
    }
  };

  const signedIn = Boolean(status?.signedIn);
  const hasClientId = Boolean(status?.hasClientId);
  const profileUrl = status?.username ? `https://www.reddit.com/user/${status.username}` : "https://www.reddit.com";

  return (
    <Detail
      isLoading={isLoading || isBusy}
      markdown={buildAccountMarkdown(status)}
      metadata={
        status ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Connection" text={signedIn ? "Signed In" : "Signed Out"} />
            <Detail.Metadata.Label title="Client ID" text={hasClientId ? "Configured" : "Not Configured"} />
            {status.username && <Detail.Metadata.Label title="Username" text={`u/${status.username}`} />}
            {status.totalKarma !== undefined && (
              <Detail.Metadata.Label title="Karma" text={formatScore(status.totalKarma)} />
            )}
            {signedIn && (
              <Detail.Metadata.Label
                title="Token Status"
                text={status.isExpired ? "Expired" : formatDuration(status.expiresInSec)}
              />
            )}
            <Detail.Metadata.Separator />
            <Detail.Metadata.Link title="Reddit Apps" target={REDDIT_APPS_URL} text="reddit.com/prefs/apps" />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            {signedIn ? (
              <>
                <Action title="Verify Account Now" icon={Icon.CheckCircle} onAction={handleVerifyLive} />
                <Action.OpenInBrowser
                  title={status?.username ? "Open Profile on Reddit" : "Open Reddit in Browser"}
                  url={profileUrl}
                  icon={Icon.Globe}
                />
                {status?.hasRefreshToken && (
                  <Action
                    title="Refresh Access Token"
                    icon={Icon.Key}
                    shortcut={modShortcut(["shift"], "t")}
                    onAction={handleRefreshToken}
                  />
                )}
                <Action
                  title="Re-Authorize with Reddit"
                  icon={Icon.PersonCircle}
                  shortcut={modShortcut(["shift"], "a")}
                  onAction={handleSignIn}
                />
              </>
            ) : hasClientId ? (
              <>
                <Action title="Sign in with Reddit" icon={Icon.PersonCircle} onAction={handleSignIn} />
                <Action.OpenInBrowser title="Open Reddit App Settings" url={REDDIT_APPS_URL} icon={Icon.Globe} />
              </>
            ) : (
              <>
                <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                <Action.OpenInBrowser title="Open Reddit App Settings" url={REDDIT_APPS_URL} icon={Icon.Globe} />
              </>
            )}
            <Action.CopyToClipboard
              title="Copy Redirect URI"
              content={REDDIT_REDIRECT_URI}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          </ActionPanel.Section>

          <ActionPanel.Section title="Tools">
            <Action
              title="Refresh Status"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={() => {
                void revalidate();
              }}
            />
            <Action
              title="Clear Public RSS Cache"
              icon={Icon.Trash}
              shortcut={modShortcut(["shift"], "x")}
              onAction={handleClearPublicCache}
            />
            {(signedIn || hasClientId) && (
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            )}
            {signedIn && (
              <Action.OpenInBrowser title="Open Reddit App Settings" url={REDDIT_APPS_URL} icon={Icon.Globe} />
            )}
          </ActionPanel.Section>

          {signedIn && (
            <ActionPanel.Section title="Danger Zone">
              <Action
                title="Sign out of Reddit"
                icon={Icon.Logout}
                style={Action.Style.Destructive}
                onAction={handleSignOut}
              />
            </ActionPanel.Section>
          )}
        </ActionPanel>
      }
    />
  );
}
