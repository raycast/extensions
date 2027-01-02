import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  type LaunchProps,
  useNavigation,
  environment,
  Detail,
  Form,
  Icon,
  Keyboard,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { useEffect, useRef, useState } from "react";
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

function PreferencesAction() {
  return (
    <Action
      title="Open Extension Preferences"
      icon={Icon.Gear}
      onAction={openExtensionPreferences}
      shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
    />
  );
}

function LoginForm({ proxy, pushed = false }: { proxy: ReturnType<typeof useProxy>; pushed?: boolean }) {
  const { gateway, address, settings, perform } = proxy;
  const { pop } = useNavigation();
  const [submitting, setSubmitting] = useState(false);
  const busy = submitting || proxy.busy;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function connect(values: Credentials) {
    if (!values.password || (settings.useResponse && !/^[0-9]{6}$/.test(values.response ?? ""))) {
      await showToast({
        style: Toast.Style.Failure,
        title: !values.password ? "Enter your password" : "Enter a six-digit one-time code",
      });
      return;
    }
    setSubmitting(true);
    try {
      if ((await perform("connect", values)) && pushed && mounted.current) pop();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Form
      enableDrafts={false}
      isLoading={busy}
      actions={
        <ActionPanel>
          {!busy && <Action.SubmitForm title="Connect Proxy" icon={Icon.Plug} onSubmit={connect} />}
          <PreferencesAction />
        </ActionPanel>
      }
    >
      <Form.Description title="OpenConnect" text={busy ? "Connecting" : "Sign in to connect"} />
      <Form.Description title="Gateway" text={gateway} />
      <Form.Description title="SOCKS5" text={address} />
      <Form.Separator />
      <Form.PasswordField id="password" title="Password" placeholder="VPN password" />
      {settings.useResponse && (
        <Form.PasswordField id="response" title="Response" placeholder="Six-digit one-time code" />
      )}
      <Form.Description title="Session" text="Kept in memory only. Passwords and codes are never saved." />
    </Form>
  );
}

export default function Command({ launchContext }: LaunchProps<{ launchContext: { resume?: boolean } }>) {
  const proxy = useProxy();
  const { status, label, traffic, active, saved, address, gateway, perform, refresh, busy } = proxy;
  const duration = useDuration(active ? status?.started : undefined);
  const { push } = useNavigation();
  const resumeOnLaunch = useRef(launchContext?.resume === true);
  useEffect(() => {
    if (!resumeOnLaunch.current || !status) return;
    resumeOnLaunch.current = false;
    if (saved) void perform("resume");
  }, [status, saved, perform]);

  async function signOut() {
    const confirmed = await confirmAlert({
      title: "Sign Out of OpenConnect?",
      message: active
        ? "This disconnects the proxy and ends your session. You’ll need to sign in again."
        : "This clears your local session. You’ll need to sign in again.",
      primaryAction: { title: "Sign Out", style: Alert.ActionStyle.Destructive },
    });
    if (confirmed) await perform("logout");
  }

  if (status?.state === "empty") return <LoginForm proxy={proxy} />;

  const actions = (
    <ActionPanel>
      {!busy && saved && (
        <Action
          title="Connect Proxy"
          icon={Icon.Plug}
          onAction={async () => {
            await perform("resume");
          }}
        />
      )}
      {!busy && active && (
        <Action
          title="Disconnect Proxy"
          icon={Icon.Power}
          onAction={async () => {
            await perform("stop");
          }}
        />
      )}
      {status?.state === "connected" && <Action.CopyToClipboard title="Copy Proxy Address" content={address} />}
      <Action
        title="Refresh Status"
        icon={Icon.ArrowClockwise}
        onAction={refresh}
        shortcut={Keyboard.Shortcut.Common.Refresh}
      />
      {!busy && saved && (
        <Action title="Sign in Again" icon={Icon.Lock} onAction={() => push(<LoginForm proxy={proxy} pushed />)} />
      )}
      <PreferencesAction />
      {!busy && (saved || (active && !!status?.started)) && (
        <ActionPanel.Section>
          <Action title="Sign out" icon={Icon.Logout} style={Action.Style.Destructive} onAction={signOut} />
        </ActionPanel.Section>
      )}
    </ActionPanel>
  );

  const degraded = status?.state === "degraded";
  const mode = busy ? "pending" : degraded || status?.error ? "error" : active ? "connected" : "offline";
  const description = {
    pending: "Please wait…",
    connected: "SOCKS5 proxy is ready",
    offline: "Session kept in memory",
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
  return <Detail isLoading={busy} actions={actions} markdown={status?.error ? panel + "\n\n" + status.error : panel} />;
}
