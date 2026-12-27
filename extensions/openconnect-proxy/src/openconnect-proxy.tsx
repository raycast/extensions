import {
  Action,
  ActionPanel,
  environment,
  Detail,
  Form,
  Icon,
  Keyboard,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { type Credentials, useProxy } from "./proxy";
import { statusPanel } from "./status-panel";

function useDuration(started?: number) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!started) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [started]);
  if (!started) return;
  const seconds = Math.max(0, Math.floor(now / 1000) - started);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

export default function Command() {
  const { status, label, traffic, active, saved, address, gateway, settings, perform, refresh, busy } = useProxy();
  const duration = useDuration(active ? status?.started : undefined);
  const [login, setLogin] = useState(false);
  const needsLogin = status?.state === "empty" || (saved && login);
  useEffect(() => {
    if (active) setLogin(false);
  }, [active]);

  async function connect(values: Credentials) {
    if (!values.password || (settings.useResponse && !/^[0-9]{6}$/.test(values.response ?? ""))) {
      await showToast({
        style: Toast.Style.Failure,
        title: !values.password ? "Enter your password" : "Enter a six-digit one-time code",
      });
      return;
    }
    await perform("connect", values);
  }

  const actions = (
    <ActionPanel>
      {!busy && needsLogin && <Action.SubmitForm title="Connect Proxy" icon={Icon.Plug} onSubmit={connect} />}
      {!busy && saved && !login && <Action title="Connect Proxy" icon={Icon.Plug} onAction={() => perform("resume")} />}
      {!busy && active && <Action title="Disconnect Proxy" icon={Icon.Power} onAction={() => perform("stop")} />}
      {status?.state === "connected" && <Action.CopyToClipboard title="Copy Proxy Address" content={address} />}
      <Action
        title="Refresh Status"
        icon={Icon.ArrowClockwise}
        onAction={refresh}
        shortcut={Keyboard.Shortcut.Common.Refresh}
      />
      {!busy && saved && (
        <Action
          title={login ? "Use Saved Session" : "Sign in Again"}
          icon={Icon.Lock}
          onAction={() => setLogin(!login)}
        />
      )}
      <Action
        title="Open Extension Preferences"
        icon={Icon.Gear}
        onAction={openExtensionPreferences}
        shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
      />
      {!busy && (saved || (active && !!status?.started)) && (
        <ActionPanel.Section>
          <Action
            title="Sign out"
            icon={Icon.Logout}
            style={Action.Style.Destructive}
            onAction={() => perform("logout")}
          />
        </ActionPanel.Section>
      )}
    </ActionPanel>
  );

  if (needsLogin)
    return (
      <Form navigationTitle="OpenConnect Proxy" enableDrafts={false} isLoading={busy} actions={actions}>
        <Form.Description title="OpenConnect" text={busy ? label : "Sign in to connect"} />
        <Form.Description title="Gateway" text={gateway} />
        <Form.Description title="SOCKS5" text={address} />
        <Form.Separator />
        <Form.PasswordField id="password" title="Password" placeholder="VPN password" />
        {settings.useResponse && (
          <Form.PasswordField id="response" title="Response" placeholder="Six-digit one-time code" />
        )}
        <Form.Description title="Keychain" text="Saves your session only. Passwords and codes are never saved." />
      </Form>
    );

  const degraded = status?.state === "degraded";
  const mode = busy ? "pending" : degraded || status?.error ? "error" : active ? "connected" : "offline";
  const description = {
    pending: "Please wait…",
    connected: "SOCKS5 proxy is ready",
    offline: "Session saved in Keychain",
    error: degraded ? "Checking local proxy…" : "Check proxy settings",
  }[mode];
  const panel = statusPanel({
    label,
    description,
    mode,
    gateway,
    address,
    duration,
    traffic,
    dark: environment.appearance === "dark",
  });
  return (
    <Detail
      navigationTitle="OpenConnect Proxy"
      isLoading={busy}
      actions={actions}
      markdown={status?.error ? panel + "\n\n" + status.error : panel}
    />
  );
}
