import {
  Action,
  ActionPanel,
  environment,
  getPreferenceValues,
  openExtensionPreferences,
  Form,
  showToast,
  Toast,
  Keyboard,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { promisify } from "node:util";
import { spawn, execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { prepareHelper } from "./vpn-helper";
import { useEffect, useState } from "react";

const cwd = environment.supportPath;
const python = ["/opt/homebrew/bin/python3", "/usr/local/bin/python3"].find(existsSync);
const statusLabels: Record<string, string> = {
  connected: "Connected",
  connecting: "Connecting",
  offline: "Disconnected",
};
type Values = { password: string; response?: string };

async function readStatus() {
  if (!python) return { label: "Homebrew Python missing", port: undefined };
  const helper = await prepareHelper(cwd);
  const { stdout } = await promisify(execFile)(python, ["-I", "-B", helper, "status"], { cwd, timeout: 4000 });
  const [state, port] = stdout.trim().split(" ");
  return { label: statusLabels[state] ?? "Unknown", port, helper };
}

export default function Command() {
  const settings = getPreferenceValues<Preferences>();
  const port = settings.port?.trim() || "21080";
  const [password, setPassword] = useState("");
  const [response, setResponse] = useState("");
  const [operation, setOperation] = useState<"Connecting" | "Disconnecting">();
  const busy = Boolean(operation);
  const { data, error, isLoading, revalidate } = usePromise(readStatus);
  const helper = error ? undefined : data?.helper;
  const activePort = error ? undefined : data?.port;
  const status = operation ?? (error ? "Unknown" : (data?.label ?? "Checking status"));

  useEffect(() => {
    if (!activePort || busy || isLoading) return;
    const timer = setTimeout(() => void revalidate(), 5000);
    return () => clearTimeout(timer);
  }, [activePort, busy, isLoading, revalidate]);

  function refresh() {
    if (!busy && !isLoading) void revalidate();
  }

  async function connect(values: Values) {
    if (busy || isLoading) return;
    if (!python) {
      await showToast({ style: Toast.Style.Failure, title: "Run brew install python first" });
      return;
    }
    if (!helper) {
      await showToast({ style: Toast.Style.Failure, title: "Helper unavailable. Refresh status to retry." });
      return;
    }
    if (!values.password || (settings.useResponse && !/^[0-9]{6}$/.test(values.response ?? ""))) {
      await showToast({
        style: Toast.Style.Failure,
        title: !values.password ? "Enter your password" : "Enter a six-digit one-time code",
      });
      return;
    }
    setOperation("Connecting");
    const toast = await showToast({ style: Toast.Style.Animated, title: "Connecting" });
    const child = spawn(python, ["-I", "-B", helper], { cwd, detached: true, stdio: ["pipe", "pipe", "ignore"] });
    child.stdin.on("error", () => {});
    child.stdin.end(JSON.stringify({ ...settings, ...values, port }) + "\n");
    let pending = "";
    let done = false;
    const finish = (ok: boolean, message: string) => {
      if (done) return;
      done = true;
      if (ok) {
        setPassword("");
        setResponse("");
      }
      toast.style = ok ? Toast.Style.Success : Toast.Style.Failure;
      toast.title = message;
      setOperation(undefined);
      void revalidate();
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
      finish(status === "OK", status === "OK" ? `Connected · SOCKS5 127.0.0.1:${port}` : status);
    });
    child.on("close", () => finish(false, "Proxy failed to start"));
  }

  function disconnect() {
    if (!python || !helper || busy || isLoading) return;
    setOperation("Disconnecting");
    execFile(python, ["-I", "-B", helper, "stop"], { cwd, timeout: 6500 }, (error, output) => {
      setOperation(undefined);
      void revalidate();
      void showToast({
        style: error ? Toast.Style.Failure : Toast.Style.Success,
        title: error ? output.trim() || "Could not disconnect" : "Disconnected",
      });
    });
  }

  return (
    <Form
      enableDrafts={false}
      isLoading={busy || isLoading}
      actions={
        <ActionPanel>
          {!activePort && <Action.SubmitForm title="Connect Proxy" onSubmit={connect} />}
          {activePort && <Action title="Disconnect Proxy" onAction={disconnect} />}
          <Action title="Refresh Status" onAction={refresh} shortcut={Keyboard.Shortcut.Common.Refresh} />
          <Action
            title="Open Extension Preferences"
            onAction={openExtensionPreferences}
            shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text={`${status} · SOCKS5 127.0.0.1:${activePort ?? port}`} />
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
