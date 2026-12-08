import { useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { type LocalClientStatus, getWildberriesClient } from "./api/client";
import { ImportCookiesFromClipboardAction } from "./components/ImportCookiesFromClipboardAction";
import { SessionCookiesForm } from "./components/SessionCookiesForm";
import { clearPublicCache, getPublicCacheCount } from "./lib/async";
import { clearCookieOverlay, clearStoredSession } from "./lib/cookies";
import { clearCooldownState } from "./lib/cooldown";
import {
  buildKeyValueTable,
  describeWbError,
  escapeMarkdownText,
  formatDateShort,
  formatDurationSec,
  formatShortPath,
  modShortcut,
  redactProxyUrl,
} from "./lib/format";
import { useScopedError } from "./lib/hooks";
import { type LiveSessionVerifyResult, verifyLiveSession } from "./services/wildberries";
import type { ExtensionPreferences, TransportAvailability } from "./types/wildberries";

interface SessionStatusSnapshot {
  status: LocalClientStatus;
  publicCacheCount: number;
  prefs: ExtensionPreferences;
}

function buildCookieDetailMarkdown(
  snapshot: SessionStatusSnapshot,
  liveVerify: LiveSessionVerifyResult | null,
): string {
  const { status, prefs } = snapshot;
  const c = status.cookies;

  const rows: Array<[string, string]> = [
    ["Session Mode", c.authenticated ? "Signed-In Account" : c.hasCookies ? "Guest Cookies" : "Guest (No Cookies)"],
    ["Active Cookie Source", c.sourceLabel],
    ["Cookies Loaded", String(c.cookieCount)],
    [
      "WBAAS Anti-Bot Cookie",
      c.hasAntibotCookies
        ? `Active${c.wbaasMeta?.expiresAt ? ` (expires ${formatDateShort(c.wbaasMeta.expiresAt)})` : ""}`
        : c.wbaasExpired
          ? `Expired${c.wbaasMeta?.expiresAt ? ` (${formatDateShort(c.wbaasMeta.expiresAt)})` : ""}`
          : "Missing (required for live search & cart)",
    ],
    [
      "Bearer JWT (wbid-sdk-access-token)",
      c.hasBearerToken
        ? c.jwtMeta?.expired
          ? `Expired${c.jwtMeta.exp ? ` (${formatDateShort(c.jwtMeta.exp)})` : ""}`
          : `Active${c.jwtMeta?.exp ? ` (expires ${formatDateShort(c.jwtMeta.exp)})` : ""}`
        : "Not Present",
    ],
  ];

  if (c.filePath) rows.push(["Cookie File", formatShortPath(c.filePath)]);
  if (c.updatedAt) rows.push(["Last Updated", formatDateShort(c.updatedAt) || c.updatedAt]);
  if (c.wbaasMeta?.browserFamily) rows.push(["WBAAS Signed Browser", c.wbaasMeta.browserFamily]);
  if (c.account?.verifiedAt) {
    rows.push([
      "Last Verified Account",
      [
        c.account.userName || (c.account.authenticated ? "Signed In" : "Guest"),
        c.account.walletDiscountPct !== undefined ? `WB Wallet -${c.account.walletDiscountPct}%` : undefined,
        formatDateShort(c.account.verifiedAt),
      ]
        .filter(Boolean)
        .join(" · "),
    ]);
  }
  if (prefs.proxyUrl?.trim()) {
    rows.push(["Configured Proxy", redactProxyUrl(prefs.proxyUrl.trim()) || "Configured"]);
  }

  const sections: string[] = [`### Wildberries Session Status\n\n${buildKeyValueTable(rows, ["Property", "Value"])}`];

  if (liveVerify) {
    sections.push(
      `#### Live Verification Result\n\n${buildKeyValueTable(
        [
          ["Summary", liveVerify.message],
          ["Account Auth", liveVerify.authenticated ? "Verified" : "Guest / Unauthenticated"],
          ["WBAAS Catalog", liveVerify.wbaasReachable ? "Reachable" : "Unavailable"],
          ["Region Dest ID", String(liveVerify.dest)],
        ],
        ["Check", "Outcome"],
      )}`,
    );
  }

  if (c.cookieNames.length > 0) {
    sections.push(`#### Loaded Cookie Names (Values Hidden)\n\n${escapeMarkdownText(c.cookieNames.join(", "))}`);
  }

  return sections.join("\n\n");
}

function buildTransportTierMarkdown(tier: TransportAvailability, snapshot: SessionStatusSnapshot): string {
  const { status, prefs } = snapshot;
  const rows: Array<[string, string]> = [
    ["Transport Tier", tier.tier],
    ["Status", tier.available ? "Available" : "Unavailable"],
    ["Active Selection", status.transport.activeTier === tier.tier ? "Currently Active" : "Standby"],
    ["Details", tier.detail],
  ];
  if (tier.resolvedPath) rows.push(["Resolved Path", formatShortPath(tier.resolvedPath)]);
  rows.push(["Configured Mode", status.transport.configuredMode]);
  rows.push(["TLS Browser Profile", status.transport.tlsBrowser]);
  rows.push(["Effective User-Agent", status.transport.effectiveUserAgent]);
  if (prefs.proxyUrl?.trim()) {
    rows.push(["Proxy", redactProxyUrl(prefs.proxyUrl.trim()) || "Configured"]);
  }

  const sections = [
    `### Transport: ${escapeMarkdownText(tier.tier)}\n\n${buildKeyValueTable(rows, ["Field", "Value"])}`,
  ];

  if (tier.tier === "wreq-js" && !tier.available) {
    sections.push(
      "#### Setup Tip\n\nInstall `wreq-js` globally (`npm install -g wreq-js`) or set the **TLS Module Path** preference to a folder containing `node_modules/wreq-js` for genuine browser TLS/HTTP2 impersonation.",
    );
  } else if (tier.tier === "impit" && !tier.available) {
    sections.push(
      "#### Setup Tip\n\nInstall `impit` globally (`npm install -g impit`) or point **TLS Module Path** to a folder containing `node_modules/impit`.",
    );
  } else if (tier.tier === "curl-impersonate" && !tier.available) {
    sections.push(
      "#### Setup Tip\n\nInstall a `curl-impersonate` / `curl_ff*` / `curl_chrome*` binary and add it to `PATH` or configure its executable path in the **curl-impersonate Path** preference.",
    );
  }

  return sections.join("\n\n");
}

function buildRuntimeMarkdown(snapshot: SessionStatusSnapshot): string {
  const { status, publicCacheCount } = snapshot;
  const rows: Array<[string, string]> = [
    ["Effective Region Dest ID", String(status.effectiveDest)],
    ["Device ID", status.deviceIdReady ? "Initialized (site_...)" : "Pending"],
    [
      "Basket CDN Routing",
      status.baskets.source === "upstreams"
        ? `Live Upstreams (${status.baskets.rangeCount} shards)`
        : `Static Fallback (${status.baskets.rangeCount} shards)`,
    ],
    ["Resolved Volume Overrides", String(status.baskets.cachedVols)],
    ["Public Catalog Cache", `${publicCacheCount} entries (public data only)`],
    ["In-Memory Cache", `${status.memoryCacheSize} entries`],
    [
      "Anti-Bot Cooldown",
      status.cooldown.active
        ? `Active (${formatDurationSec(status.cooldown.remainingSec)} remaining · scope: ${status.cooldown.scope})`
        : "Inactive",
    ],
  ];

  const sections = [`### Runtime, Geo & Cache\n\n${buildKeyValueTable(rows, ["Component", "State"])}`];
  if (status.cooldown.active && status.cooldown.message) {
    sections.push(
      `#### Cooldown Diagnostic\n\n${buildKeyValueTable(
        [
          ["Reason", status.cooldown.message],
          ...(status.cooldown.transportSummary
            ? [["Transport", status.cooldown.transportSummary] as [string, string]]
            : []),
          ...(status.cooldown.cookieSourceLabel
            ? [["Cookies", status.cooldown.cookieSourceLabel] as [string, string]]
            : []),
        ],
        ["Field", "Details"],
      )}`,
    );
  }
  return sections.join("\n\n");
}

export default function SessionStatusCommand() {
  const abortable = useRef<AbortController>(undefined);
  const activeFetchKeyRef = useRef<string>("");
  const verifyingRef = useRef(false);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [isVerifying, setIsVerifying] = useState(false);
  const [liveVerify, setLiveVerify] = useState<LiveSessionVerifyResult | null>(null);
  const requestKey = `status:${refreshNonce}`;

  const {
    data: snapshot,
    isLoading,
    error,
  } = usePromise(
    async (nonce: number, key: string): Promise<SessionStatusSnapshot> => {
      void nonce;
      activeFetchKeyRef.current = key;
      const client = getWildberriesClient();
      const status = await client.getStatusLocal(abortable.current?.signal);
      const prefs = getPreferenceValues<ExtensionPreferences>();
      return {
        status,
        publicCacheCount: getPublicCacheCount(),
        prefs,
      };
    },
    [refreshNonce, requestKey],
    {
      abortable,
      failureToastOptions: { title: "Failed to Load Session Status" },
    },
  );

  const activeError = useScopedError(requestKey, error, isLoading, activeFetchKeyRef);
  const errorInfo = activeError ? describeWbError(activeError) : null;

  function refreshLocal() {
    setRefreshNonce((n) => n + 1);
  }

  async function handleVerifyLive() {
    if (verifyingRef.current) return;
    verifyingRef.current = true;
    setIsVerifying(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Verifying Wildberries Session..." });
    try {
      const client = getWildberriesClient();
      const res = await verifyLiveSession(client);
      setLiveVerify(res);
      toast.style = Toast.Style.Success;
      toast.title = res.authenticated ? "Session Verified" : "Guest Connectivity Checked";
      toast.message = res.message;
      refreshLocal();
    } catch (err) {
      toast.hide();
      await showFailureToast(err, { title: "Session Verification Failed" });
      refreshLocal();
    } finally {
      verifyingRef.current = false;
      setIsVerifying(false);
    }
  }

  async function handleClearPublicCache() {
    const confirmed = await confirmAlert({
      title: "Clear Public Catalog Cache?",
      message: "Clears cached public product cards, search pages, reviews, and recently inspected items.",
      primaryAction: { title: "Clear Cache", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    clearPublicCache();
    getWildberriesClient().clearMemoryCache();
    await showToast({ style: Toast.Style.Success, title: "Public Cache Cleared" });
    refreshLocal();
  }

  async function handleResetCooldown() {
    const confirmed = await confirmAlert({
      title: "Reset Anti-Bot Cooldown?",
      message:
        "Resets the local anti-bot/auth cooldown timer. Refresh x_wbaas_token in your browser before retrying if Wildberries challenged your session.",
      primaryAction: { title: "Reset Cooldown", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    await clearCooldownState();
    await showToast({ style: Toast.Style.Success, title: "Cooldown Reset" });
    refreshLocal();
  }

  async function handleClearSavedCookies() {
    const confirmed = await confirmAlert({
      title: "Clear Saved Session Cookies?",
      message:
        "Removes saved session cookies and rotated cookie overlays from Raycast's encrypted LocalStorage. Preferences (Session Cookies / Cookie File) are not modified.",
      primaryAction: { title: "Clear Saved Cookies", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    const client = getWildberriesClient();
    client.invalidateSession();
    await clearStoredSession();
    await clearCookieOverlay();
    await clearCooldownState();
    await client.reloadSession();
    setLiveVerify(null);
    await showToast({ style: Toast.Style.Success, title: "Saved Session Cookies Cleared" });
    refreshLocal();
  }

  const warnings: Array<{ id: string; title: string; subtitle: string; detail: string; tint: Color }> = [];
  if (snapshot) {
    const { status, prefs } = snapshot;
    const hasCookieFilePref = Boolean(prefs.cookieFilePath?.trim());

    if (hasCookieFilePref && status.cookies.source === "preference") {
      warnings.push({
        id: "pref-shadows-file",
        title: "Session Cookies Preference Shadows Cookie File",
        subtitle: "Clear Session Cookies in Preferences to use Cookie File",
        detail: buildKeyValueTable(
          [
            ["Active Source", "Extension Preference (Session Cookies)"],
            ["Ignored File", formatShortPath(prefs.cookieFilePath!.trim())],
            [
              "Fix",
              "Open Extension Preferences and clear the Session Cookies password field so the Cookie File path becomes active.",
            ],
          ],
          ["Field", "Details"],
        ),
        tint: Color.Orange,
      });
    } else if (hasCookieFilePref && status.cookies.source === "local_storage") {
      warnings.push({
        id: "ls-newer-than-file",
        title: "Saved LocalStorage Session Is Newer Than Cookie File",
        subtitle: "Update Cookie File or clear saved cookies to switch back",
        detail: buildKeyValueTable(
          [
            ["Active Source", "Saved Session (LocalStorage)"],
            ["Configured File", formatShortPath(prefs.cookieFilePath!.trim())],
            [
              "Behavior",
              "Wildberries prefers whichever cookie import is newer. Re-saving your Cookie File automatically takes precedence, or you can clear saved LocalStorage cookies.",
            ],
          ],
          ["Field", "Details"],
        ),
        tint: Color.Yellow,
      });
    }

    if (status.cookies.fileError) {
      warnings.push({
        id: "file-error",
        title: "Cookie File Warning",
        subtitle: status.cookies.fileError,
        detail: buildKeyValueTable(
          [
            ["File Path", status.cookies.filePath ? formatShortPath(status.cookies.filePath) : "Configured path"],
            ["Problem", status.cookies.fileError],
          ],
          ["Field", "Details"],
        ),
        tint: Color.Red,
      });
    }

    if (status.uaMismatchWarning) {
      warnings.push({
        id: "ua-mismatch",
        title: "Custom User-Agent Differs From x_wbaas_token",
        subtitle: "Clear Custom User-Agent in Preferences to prevent HTTP 498",
        detail: buildKeyValueTable(
          [
            ["Warning", status.uaMismatchWarning],
            ["Signed UA", status.cookies.wbaasMeta?.userAgent || "Embedded in x_wbaas_token"],
          ],
          ["Field", "Details"],
        ),
        tint: Color.Orange,
      });
    }

    if (status.transport.proxyUnsupportedOnActiveTier) {
      warnings.push({
        id: "proxy-unsupported",
        title: "Proxy Requires wreq-js, impit, or curl-impersonate",
        subtitle: "Built-in Node fetch cannot route through the configured proxy",
        detail: buildKeyValueTable(
          [
            ["Configured Proxy", redactProxyUrl(prefs.proxyUrl || "") || "Configured"],
            ["Active Transport", status.transport.activeDetail],
            [
              "Fix",
              "Install wreq-js or impit globally, configure curl-impersonate Path, or clear HTTP/SOCKS Proxy URL in Extension Preferences.",
            ],
          ],
          ["Field", "Details"],
        ),
        tint: Color.Red,
      });
    }

    if (status.cooldown.active) {
      warnings.push({
        id: "cooldown-active",
        title: `Anti-Bot / Auth Cooldown Active (${formatDurationSec(status.cooldown.remainingSec)})`,
        subtitle: `Scope: ${status.cooldown.scope || "wbaas"}`,
        detail: buildKeyValueTable(
          [
            ["Remaining", formatDurationSec(status.cooldown.remainingSec)],
            ["Scope", status.cooldown.scope || "wbaas"],
            ["Message", status.cooldown.message || "Cooldown active"],
            ...(status.cooldown.transportSummary
              ? [["Transport", status.cooldown.transportSummary] as [string, string]]
              : []),
            ...(status.cooldown.cookieSourceLabel
              ? [["Cookies", status.cooldown.cookieSourceLabel] as [string, string]]
              : []),
            [
              "Auto-Recovery",
              "Importing newer cookies or updating your Cookie File automatically clears this cooldown.",
            ],
          ],
          ["Field", "Details"],
        ),
        tint: Color.Red,
      });
    }
  }

  function renderActionPanel(primary: "verify" | "prefs" | "refresh") {
    return (
      <ActionPanel>
        <ActionPanel.Section title="Session Actions">
          {primary === "verify" ? (
            <Action title="Verify Live Session" icon={Icon.CheckCircle} onAction={handleVerifyLive} />
          ) : primary === "prefs" ? (
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          ) : (
            <Action title="Refresh Local Status" icon={Icon.ArrowClockwise} onAction={refreshLocal} />
          )}
          <Action.Push
            title="Update Session Cookies"
            icon={Icon.Key}
            target={
              <SessionCookiesForm
                initialUserAgent={snapshot?.prefs.userAgent || ""}
                initialGeoDest={snapshot?.status.effectiveDest}
                onSaved={refreshLocal}
              />
            }
          />
          <ImportCookiesFromClipboardAction shortcut={modShortcut(["shift"], "b")} onImported={refreshLocal} />
          {primary !== "verify" ? (
            <Action
              title="Verify Live Session"
              icon={Icon.CheckCircle}
              shortcut={modShortcut(["shift"], "v")}
              onAction={handleVerifyLive}
            />
          ) : null}
          {primary !== "refresh" ? (
            <Action
              title="Refresh Local Status"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={refreshLocal}
            />
          ) : null}
          <Action.OpenInBrowser title="Open Wildberries in Browser" url="https://www.wildberries.ru/" />
          {primary !== "prefs" ? (
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          ) : null}
        </ActionPanel.Section>

        <ActionPanel.Section title="Maintenance">
          <Action
            title="Clear Public Catalog Cache"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            onAction={handleClearPublicCache}
          />
          <Action
            title="Reset Anti-Bot Cooldown"
            icon={Icon.Clock}
            style={Action.Style.Destructive}
            onAction={handleResetCooldown}
          />
          <Action
            title="Clear Saved Session Cookies"
            icon={Icon.XMarkCircle}
            style={Action.Style.Destructive}
            onAction={handleClearSavedCookies}
          />
        </ActionPanel.Section>
      </ActionPanel>
    );
  }

  return (
    <List
      isLoading={isLoading || isVerifying}
      isShowingDetail={Boolean(snapshot) && !activeError}
      searchBarPlaceholder="Filter session diagnostics and transport tiers..."
    >
      {errorInfo && !snapshot ? (
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Orange }}
          title={errorInfo.title || "Failed to Load Session Status"}
          description={[errorInfo.message, errorInfo.hint].filter(Boolean).join("\n\n")}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={refreshLocal} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              <Action.Push
                title="Update Session Cookies"
                icon={Icon.Key}
                target={<SessionCookiesForm onSaved={refreshLocal} />}
              />
              <ImportCookiesFromClipboardAction shortcut={modShortcut(["shift"], "b")} onImported={refreshLocal} />
            </ActionPanel>
          }
        />
      ) : null}

      {snapshot ? (
        <>
          <List.Section title="Session Overview" subtitle="Local status (0 network calls until Verify)">
            <List.Item
              key="session-summary"
              icon={
                snapshot.status.cookies.authenticated
                  ? { source: Icon.CheckCircle, tintColor: Color.Green }
                  : snapshot.status.cookies.hasAntibotCookies
                    ? { source: Icon.Shield, tintColor: Color.Blue }
                    : { source: Icon.ExclamationMark, tintColor: Color.Orange }
              }
              title={
                snapshot.status.cookies.authenticated
                  ? "Signed-In Session Ready"
                  : snapshot.status.cookies.hasAntibotCookies
                    ? "Guest Catalog Session (WBAAS Active)"
                    : "No Active WBAAS / Account Session"
              }
              subtitle={snapshot.status.cookies.sourceLabel}
              accessories={[
                {
                  tag: {
                    value: `${snapshot.status.cookies.cookieCount} cookies`,
                    color: snapshot.status.cookies.cookieCount > 0 ? Color.Purple : Color.SecondaryText,
                  },
                },
              ]}
              detail={<List.Item.Detail markdown={buildCookieDetailMarkdown(snapshot, liveVerify)} />}
              actions={renderActionPanel("verify")}
            />
          </List.Section>

          {warnings.length > 0 ? (
            <List.Section title="Warnings & Cooldown" subtitle={`${warnings.length} attention items`}>
              {warnings.map((w, idx) => (
                <List.Item
                  key={`warn-${w.id}-${idx}`}
                  icon={{ source: Icon.ExclamationMark, tintColor: w.tint }}
                  title={w.title}
                  subtitle={w.subtitle}
                  detail={<List.Item.Detail markdown={`### ${escapeMarkdownText(w.title)}\n\n${w.detail}`} />}
                  actions={renderActionPanel("prefs")}
                />
              ))}
            </List.Section>
          ) : null}

          <List.Section
            title="TLS Transport Chain"
            subtitle={`Active: ${snapshot.status.transport.activeTier} (${snapshot.status.transport.tlsBrowser})`}
          >
            {snapshot.status.transport.tiers.map((tier, idx) => {
              const isActive = snapshot.status.transport.activeTier === tier.tier;
              return (
                <List.Item
                  key={`tier-${tier.tier}-${idx}`}
                  icon={
                    isActive
                      ? { source: Icon.Bolt, tintColor: Color.Green }
                      : tier.available
                        ? { source: Icon.CheckCircle, tintColor: Color.Blue }
                        : { source: Icon.Circle, tintColor: Color.SecondaryText }
                  }
                  title={tier.tier === "fetch" ? "Built-in Node fetch" : tier.tier}
                  subtitle={tier.detail}
                  accessories={[
                    isActive
                      ? { tag: { value: "Active", color: Color.Green } }
                      : tier.available
                        ? { tag: { value: "Available", color: Color.Blue } }
                        : { tag: { value: "Not Found", color: Color.SecondaryText } },
                  ]}
                  detail={<List.Item.Detail markdown={buildTransportTierMarkdown(tier, snapshot)} />}
                  actions={renderActionPanel("prefs")}
                />
              );
            })}
          </List.Section>

          <List.Section title="Region, Baskets & Cache">
            <List.Item
              key="runtime-cache"
              icon={Icon.Globe}
              title={`Region Dest ${snapshot.status.effectiveDest}`}
              subtitle={`${snapshot.publicCacheCount} cached · ${snapshot.status.baskets.rangeCount} basket shards`}
              accessories={[
                snapshot.status.cooldown.active
                  ? { tag: { value: "Cooldown", color: Color.Red } }
                  : { tag: { value: "Healthy", color: Color.Green } },
              ]}
              detail={<List.Item.Detail markdown={buildRuntimeMarkdown(snapshot)} />}
              actions={renderActionPanel("refresh")}
            />
          </List.Section>
        </>
      ) : null}
    </List>
  );
}
