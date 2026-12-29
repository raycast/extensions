import { environment, getPreferenceValues, launchCommand, LaunchType, showToast, Toast } from "@raycast/api";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { useCallback, useEffect, useRef, useState } from "react";
import { prepareHelper, watchSession } from "./vpn-helper";
import { monitorTunnel, type Speed } from "./traffic";

const cwd = environment.supportPath;
const defaultPort = "21080";
const python = ["/opt/homebrew/bin/python3", "/usr/local/bin/python3"].find(existsSync);
export type Credentials = { password: string; response?: string };
type Operation = "connect" | "resume" | "stop" | "logout";
type Status = {
  state: "degraded" | "connected" | "connecting" | "saved" | "empty" | "error";
  port?: string;
  started?: number;
  gateway?: string;
  error?: string;
};
const operations = { connect: "Connecting", resume: "Connecting", stop: "Disconnecting", logout: "Signing Out" };
const successMessages = new Map([
  ["OK", "Connected"],
  ["SIGNED_OUT", "Signed Out"],
  ["STOPPED", "Disconnected"],
]);
const labels = {
  connected: "Connected",
  degraded: "Proxy Unavailable",
  connecting: "Connecting",
  empty: "Authentication Required",
  saved: "Disconnected",
  error: "Status Unavailable",
};

export function openManager(resume = false) {
  return launchCommand({ name: "openconnect-proxy", type: LaunchType.UserInitiated, context: { resume } });
}

async function run(command: Operation | "status", credentials?: Credentials) {
  if (!python) throw new Error("Run brew install python first");
  const settings = getPreferenceValues<Preferences>();
  const port = settings.port?.trim() || defaultPort;
  const helper = await prepareHelper(cwd);
  return new Promise<string>((resolve, reject) => {
    const child = spawn(python, ["-I", "-B", helper, command], {
      cwd,
      detached: true,
      stdio: ["pipe", "pipe", "ignore"],
    });
    let output = "";
    const timeout = setTimeout(
      () => {
        child.kill();
        reject(new Error("Proxy helper timed out"));
      },
      command === "status" ? 6500 : command === "stop" ? 9000 : 115000,
    );
    child.stdin.on("error", () => {});
    child.stdin.end(JSON.stringify({ ...settings, port, ...credentials }) + "\n");
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      output += chunk;
      const end = output.indexOf("\n");
      if (end < 0) return;
      clearTimeout(timeout);
      child.unref();
      child.stdout.destroy();
      resolve(output.slice(0, end).trim());
    });
    child.on("error", () => {
      clearTimeout(timeout);
      reject(new Error("Could not start the proxy helper"));
    });
    child.on("close", () => {
      clearTimeout(timeout);
      reject(new Error("Proxy helper exited unexpectedly"));
    });
  });
}

async function readStatus(): Promise<Status> {
  const result = await run("status");
  if (result === "empty" || result === "saved" || result === "offline")
    return { state: result === "saved" ? "saved" : "empty" };
  const [state, port, started, gateway] = result.split(" ");
  if (state !== "connected" && state !== "degraded" && state !== "connecting") throw new Error(result);
  return { state, port, started: Number(started) || undefined, gateway };
}

function useTraffic(port?: string, started?: number) {
  const key = port && [port, started].join("/");
  const [samples, setSamples] = useState<{ key: string; history: Speed[] }>();
  useEffect(() => {
    if (!port || !key) {
      setSamples(undefined);
      return;
    }
    // A background widget finishes on its first non-loading render. Allow
    // two counter reads, but never block the card indefinitely on nettop.
    const timeout = setTimeout(() => setSamples({ key, history: [] }), 5000);
    const stop = monitorTunnel(port, (sample) => {
      if (sample) clearTimeout(timeout);
      setSamples((previous) => {
        if (!sample) return previous?.key === key ? { key, history: [] } : undefined;
        const history = previous?.key === key ? previous.history : [];
        return { key, history: [...history.slice(-29), sample] };
      });
    });
    return () => {
      clearTimeout(timeout);
      stop();
    };
  }, [port, key]);
  return {
    traffic: samples?.key === key ? (samples?.history ?? []) : [],
    sampling: !!key && samples?.key !== key,
  };
}

export function useProxy() {
  const settings = getPreferenceValues<Preferences>();
  const [status, setStatus] = useState<Status>();
  const [operation, setOperation] = useState<Operation>();
  const pending = useRef(false);
  const revision = useRef(0);
  const reading = useRef(false);
  const updateStatus = useCallback(async () => {
    if (reading.current) return;
    reading.current = true;
    const id = ++revision.current;
    try {
      const value = await readStatus();
      if (revision.current === id) setStatus(value);
    } catch (error) {
      if (revision.current === id) setStatus({ state: "error", error: (error as Error).message });
    } finally {
      if (revision.current === id) reading.current = false;
    }
  }, []);
  const refresh = useCallback(async () => {
    if (!pending.current) await updateStatus();
  }, [updateStatus]);

  useEffect(() => {
    const unsubscribe = watchSession(cwd, refresh);
    void refresh();
    // Keep a health check for failures that leave the control socket in place.
    const timer = setInterval(refresh, 5000);
    return () => {
      unsubscribe();
      clearInterval(timer);
      revision.current++;
      reading.current = false;
    };
  }, [refresh]);

  const address = "127.0.0.1:" + (status?.port || settings.port?.trim() || defaultPort);
  const label = operation ? operations[operation] : status ? labels[status.state] : "Checking Status";
  const active = status?.state === "connected" || status?.state === "degraded";
  const saved = status?.state === "saved";
  const gateway = status?.gateway ?? settings.gateway;
  const busy = !!operation || status?.state === "connecting" || !status;
  const { traffic, sampling } = useTraffic(
    !busy && status.state === "connected" ? status.port : undefined,
    status?.started,
  );

  async function perform(action: Operation, credentials?: Credentials) {
    if (pending.current) return;
    pending.current = true;
    revision.current++;
    reading.current = false;
    setOperation(action);
    let result: string;
    try {
      result = await run(action, credentials);
    } catch (error) {
      result = (error as Error).message;
    } finally {
      await updateStatus();
      pending.current = false;
      setOperation(undefined);
    }
    if (result === "AUTH_REQUIRED") {
      await showToast({ style: Toast.Style.Failure, title: "Session expired. Sign in again." });
      return;
    }
    const message = successMessages.get(result);
    await showToast({
      style: message ? Toast.Style.Success : Toast.Style.Failure,
      title: message ?? result,
    });
    return result === "OK";
  }

  return {
    status,
    label,
    active,
    saved,
    address,
    gateway,
    settings,
    perform,
    refresh,
    busy,
    operation,
    traffic,
    sampling,
  };
}
