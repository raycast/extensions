import {
  Action,
  ActionPanel,
  environment,
  getPreferenceValues,
  openExtensionPreferences,
  Form,
  showToast,
  Toast,
} from "@raycast/api";
import { spawn, execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { useEffect, useState } from "react";

const helper = join(environment.assetsPath, "vpn.py");
const python = ["/opt/homebrew/bin/python3", "/usr/local/bin/python3"].find(existsSync);
const statusLabels: Record<string, string> = {
  connected: "Connected",
  connecting: "Connecting",
  offline: "Disconnected",
};
type Values = { password: string; response?: string };

export default function Command() {
  const settings = getPreferenceValues<Preferences>();
  const [activePort, setActivePort] = useState<string>();
  const [password, setPassword] = useState("");
  const [response, setResponse] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("Checking status");
  useEffect(() => {
    if (!python) {
      setStatus("Homebrew Python missing");
      return;
    }
    if (busy) return;
    let active = true;
    const child = execFile(python, [helper, "status"], { timeout: 4000 }, (error, output) => {
      if (!active) return;
      const [state, port] = output.trim().split(" ");
      setActivePort(error ? undefined : port);
      setStatus(error ? "Unknown" : (statusLabels[state] ?? "Unknown"));
    });
    return () => {
      active = false;
      if (child.exitCode === null) child.kill();
    };
  }, [busy]);

  async function connect(values: Values) {
    if (busy) return;
    if (!python) {
      await showToast({ style: Toast.Style.Failure, title: "Run brew install python first" });
      return;
    }
    if (!values.password || (settings.useResponse && !/^[0-9]{6}$/.test(values.response ?? ""))) {
      await showToast({
        style: Toast.Style.Failure,
        title: !values.password ? "Enter your password" : "Enter a six-digit one-time code",
      });
      return;
    }
    setStatus("Connecting");
    setBusy(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Connecting" });
    const child = spawn(python, [helper], { detached: true, stdio: ["pipe", "pipe", "ignore"] });
    child.stdin.on("error", () => {});
    child.stdin.end(JSON.stringify({ ...settings, ...values }) + "\n");
    setPassword("");
    setResponse("");
    let pending = "";
    let done = false;
    const finish = (ok: boolean, message: string) => {
      if (done) return;
      done = true;
      toast.style = ok ? Toast.Style.Success : Toast.Style.Failure;
      toast.title = message;
      setBusy(false);
      child.unref();
      child.stdout.destroy();
    };
    child.on("error", () => finish(false, "Could not start the helper"));
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      pending += chunk;
      const end = pending.indexOf("\n");
      if (end === -1) return;
      const status = pending.slice(0, end).trim();
      finish(status === "OK", status === "OK" ? `Connected · SOCKS5 127.0.0.1:${settings.port}` : status);
    });
    child.on("close", () => finish(false, "Proxy failed to start"));
  }

  function disconnect() {
    if (!python || busy) return;
    setStatus("Disconnecting");
    setBusy(true);
    execFile(python, [helper, "stop"], { timeout: 6500 }, (error, output) => {
      setBusy(false);
      void showToast({
        style: error ? Toast.Style.Failure : Toast.Style.Success,
        title: error ? output.trim() || "Could not disconnect" : "Disconnected",
      });
    });
  }

  return (
    <Form
      enableDrafts={false}
      isLoading={busy}
      actions={
        <ActionPanel>
          {!activePort && <Action.SubmitForm title="Connect Proxy" onSubmit={connect} />}
          <Action title="Disconnect Proxy" onAction={disconnect} />
          <Action
            title="Open Extension Preferences"
            onAction={openExtensionPreferences}
            shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text={`${status} · SOCKS5 127.0.0.1:${activePort ?? settings.port}`} />
      {!activePort && <Form.Description title="Gateway" text={settings.gateway} />}
      {!activePort && (
        <Form.PasswordField
          id="password"
          title="Password"
          placeholder="VPN password"
          value={password}
          onChange={setPassword}
        />
      )}
      {!activePort && settings.useResponse && (
        <Form.PasswordField
          id="response"
          title="Response"
          placeholder="Six-digit one-time code"
          value={response}
          onChange={setResponse}
        />
      )}
    </Form>
  );
}
