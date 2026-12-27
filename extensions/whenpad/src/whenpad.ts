import { getPreferenceValues } from "@raycast/api";
import { execFile } from "node:child_process";
import { useEffect, useState } from "react";

const app = "/Applications/WhenPad.app";
const requirement =
  'anchor apple generic and identifier "app.whenpad.mac" and certificate leaf[subject.OU] = "NZ57575BWX" and info[WhenPadRaycastProtocol] = "2"';

export const horizons = [
  ["today", "Today"],
  ["tomorrow", "Tomorrow"],
  ["this_week", "Week"],
  ["this_month", "Month"],
  ["this_quarter", "Quarter"],
  ["this_year", "Year"],
] as const;

export interface Row {
  id: string;
  title: string;
  section: string;
  bucket?: string;
  hasNote: boolean;
  canComplete: boolean;
  warning?: "finalPunt" | "probation";
  revision: string;
}

interface Response {
  rows?: Row[];
  more?: boolean;
  title?: string;
  destination?: string;
  mutated?: boolean;
  error?: string;
}

type Request =
  | { op: "preview" | "add"; text: string; bucket?: string }
  | { op: "browse" | "search"; text: string; section?: string }
  | { op: "move"; id: string; revision: string; source: string; bucket: string; confirmedPunt: boolean }
  | { op: "complete"; id: string; revision: string };

export const denied = "Copy a new key from WhenPad → Settings → Privacy → Raycast, then update Extension Preferences.";
const unavailable = "Check that a compatible WhenPad app is in Applications and your local pad is available.";
class PadError extends Error {}
export class UnconfirmedWrite extends PadError {}

// Raycast can include the error in a public issue. Only share our own fixed messages,
// never native errors, item URLs or stacks.
export function failureMessage(error: unknown): string {
  return error instanceof PadError ? error.message : unavailable;
}

function run(file: string, args: string[], signal?: AbortSignal, input?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      file,
      args,
      {
        timeout: 10000,
        maxBuffer: 4 * 1024 * 1024,
        signal,
        env: { PATH: "/usr/bin:/bin" },
      },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
    // A child that exits before reading the pipe reports failure through the callback.
    child.stdin?.on("error", () => {}).end(input);
  });
}

export async function verifiedApp(signal?: AbortSignal): Promise<string> {
  try {
    await run("/usr/bin/codesign", ["--verify", "-R=" + requirement, app], signal);
    return app;
  } catch {
    throw new PadError(unavailable);
  }
}

export async function request(payload: Request, signal?: AbortSignal): Promise<Response> {
  const key = getPreferenceValues<Preferences>().key.trim();
  if (Buffer.byteLength(key) !== 72) throw new PadError(denied);
  if ("text" in payload && payload.text.length > 4096) throw new PadError("Use 4,096 characters or fewer.");
  const bundle = await verifiedApp(signal);
  const writing = payload.op === "add" || payload.op === "complete" || payload.op === "move";
  let result: Response;
  try {
    const output = await run(
      bundle + "/Contents/MacOS/WhenPad",
      ["--raycast"],
      signal,
      JSON.stringify({ ...payload, key }),
    );
    result = JSON.parse(output);
    if (!result.error) {
      if (writing && !result.mutated) throw new Error();
      if (payload.op !== "complete" && (writing || payload.op === "preview") && !result.destination) throw new Error();
      if ((payload.op === "browse" || payload.op === "search") && !Array.isArray(result.rows)) throw new Error();
    }
  } catch {
    if (writing) throw new UnconfirmedWrite("Check your pad before trying again.");
    throw new PadError(unavailable);
  }
  if (result.error === "denied") throw new PadError(denied);
  if (result.error === "changed") throw new PadError("This task changed. Review the refreshed list.");
  if (result.error === "invalid") throw new PadError("Check the task text and try again.");
  if (result.error) throw new PadError(unavailable);
  return result;
}

interface State {
  option: string;
  id?: string;
  result?: Response;
  error?: string;
}

export function usePad(op: "preview" | "browse" | "search", text: string, option = "", revision = 0) {
  const [state, setState] = useState<State>();
  const id = JSON.stringify([op, text, option, revision]);
  const active = op === "browse" || !!text.trim();
  useEffect(() => {
    if (!active) {
      setState(undefined);
      return;
    }
    // Keep list rows visible but inert while refreshing. Never reuse a stale preview.
    setState((old) =>
      op !== "preview" && old?.result && old.option === option ? { option, result: old.result } : undefined,
    );
    const controller = new AbortController();
    const timer = setTimeout(
      async () => {
        const { signal } = controller;
        try {
          const result = await request(
            op === "preview" ? { op, text, bucket: option || undefined } : { op, text, section: option || undefined },
            signal,
          );
          if (!signal.aborted) setState({ id, option, result });
        } catch (error) {
          if (!signal.aborted) setState({ id, option, error: failureMessage(error) });
        }
      },
      text ? 180 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [active, id, op, text, option]);
  const loading = active && state?.id !== id;
  return {
    loading,
    result: active && state?.option === option && (!loading || op !== "preview") ? state?.result : undefined,
    error: active && !loading ? state?.error : undefined,
    clear: () => setState(undefined),
  };
}
