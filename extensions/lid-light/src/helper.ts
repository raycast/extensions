import { LocalStorage } from "@raycast/api";
import { raycastSession, startLidLightWorker } from "swift:../swift/lid-light-helper";
import { lstat } from "node:fs/promises";
import { createConnection } from "node:net";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
const uid = process.getuid?.();
const socketDirectory = `/tmp/raycast-lid-light-${uid}`;
const socketPath = join(socketDirectory, "control.sock");
const resumeKey = "resume-with-raycast";
const stoppedSessionKey = "stopped-raycast-session";

export const effects = {
  none: "Steady",
  breathe: "Breathe",
  pulse: "Pulse",
  heartbeat: "Heartbeat",
  sound: "Sound",
} as const;
export type Effect = keyof typeof effects;

export interface State {
  supported: boolean;
  originalRunning: boolean;
  setting?: "on" | "off";
  glow: number;
  direct: boolean;
  soundAvailable: boolean;
  lidAvailable: boolean;
  brightness: number;
  chosenBrightness: number;
  displayBrightnessAvailable: boolean;
  followsDisplayBrightness: boolean;
  effect: Effect;
  battery: boolean;
  charging: boolean;
  chargingNow: boolean;
  lid: boolean;
  lidKeepsMacAwake: boolean;
  morse?: string;
  morseLoops: boolean;
  lastMorse: string;
  resumeWithRaycast: boolean;
  soundError?: string;
}

type WorkerRequest =
  | { operation: "status" | "toggle" | "takeOver" | "quit" | "stopMorse" }
  | { operation: "displayBrightness" | "battery" | "charging" | "lid"; enabled?: boolean }
  | { operation: "brightness"; level: number }
  | { operation: "effect"; effect: Effect }
  | { operation: "morse"; text: string; loops: boolean };

export type Request = WorkerRequest | { operation: "resume" };

type WorkerState = Omit<State, "resumeWithRaycast">;

interface Reply {
  state?: WorkerState;
  error?: string;
}

class HelperUnavailable extends Error {}
class HelperStopping extends Error {}
class ResumeSuspended extends Error {}

async function exchange(request: WorkerRequest): Promise<WorkerState> {
  try {
    const info = await lstat(socketDirectory);
    if (!info.isDirectory() || info.uid !== uid || (info.mode & 0o777) !== 0o700) {
      throw new Error("The Lid Light helper’s connection directory is invalid.");
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new HelperUnavailable();
    throw error;
  }

  return new Promise((resolve, reject) => {
    const socket = createConnection(socketPath);
    let response = "";

    socket.setEncoding("utf8");
    socket.setTimeout(request.operation === "toggle" ? 120_000 : 8_000);
    socket.once("connect", () => socket.write(JSON.stringify(request) + "\n"));
    socket.once("timeout", () => socket.destroy(new Error("The Lid Light helper did not respond.")));
    socket.once("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT" || error.code === "ECONNREFUSED") {
        reject(new HelperUnavailable());
      } else {
        reject(error);
      }
    });
    socket.once("close", () => reject(new Error("The Lid Light helper closed the connection.")));
    socket.on("data", (chunk: string) => {
      response += chunk;
      if (response.length > 8192) {
        socket.destroy(new Error("The Lid Light helper returned an oversized response."));
        return;
      }
      const end = response.indexOf("\n");
      if (end === -1) return;
      try {
        const reply: Reply = JSON.parse(response.slice(0, end));
        if (reply.error === "The Lid Light helper is stopping.") throw new HelperStopping(reply.error);
        if (!reply.state) throw new Error(reply.error ?? "The Lid Light helper returned an invalid response.");
        resolve(reply.state);
      } catch (error) {
        reject(error);
      } finally {
        socket.destroy();
      }
    });
  });
}

async function sendWorker(
  request: WorkerRequest,
  launch = true,
  mayResume?: () => Promise<boolean>,
): Promise<WorkerState> {
  let nextLaunchAttempt = 0;
  for (let attempt = 0; attempt < 40; attempt++) {
    if (mayResume && !(await mayResume())) throw new ResumeSuspended();
    try {
      return await exchange(request);
    } catch (error) {
      if (!(error instanceof HelperUnavailable || error instanceof HelperStopping)) throw error;
      if (!launch) throw new Error("The Lid Light helper is stopped.");
      if (error instanceof HelperStopping) {
        // Wait until the previous worker exits before starting another one.
        nextLaunchAttempt = attempt + 1;
      } else if (attempt >= nextLaunchAttempt) {
        try {
          await startLidLightWorker();
        } catch (error) {
          throw new Error(`Couldn’t start the Lid Light helper. ${errorMessage(error)}`);
        }
        nextLaunchAttempt = attempt + 6;
      }
    }
    await delay(150);
  }
  throw new Error("The Lid Light helper did not start. Try the command again.");
}

async function resumeEnabled(): Promise<boolean> {
  return (await LocalStorage.getItem<boolean>(resumeKey)) === true;
}

export async function send(request: Request, launch = true): Promise<State> {
  if (request.operation === "resume") {
    const state = await sendWorker({ operation: "status" }, launch);
    const enabled = !(await resumeEnabled());
    await LocalStorage.setItem(resumeKey, enabled);
    return { ...state, resumeWithRaycast: enabled };
  }

  if (request.operation === "quit") {
    const session = await raycastSession();
    const previous = await LocalStorage.getItem<number>(stoppedSessionKey);
    await LocalStorage.setItem(stoppedSessionKey, session);
    try {
      return { ...(await sendWorker(request, false)), resumeWithRaycast: await resumeEnabled() };
    } catch (error) {
      if (previous === undefined) await LocalStorage.removeItem(stoppedSessionKey);
      else await LocalStorage.setItem(stoppedSessionKey, previous);
      throw error;
    }
  }

  const state = await sendWorker(request, launch);
  // A user-initiated command explicitly restarts the helper after Stop Helper.
  if (launch) await LocalStorage.removeItem(stoppedSessionKey);
  return { ...state, resumeWithRaycast: await resumeEnabled() };
}

/** Raycast schedules this only while it is running. Stop Helper suspends it for the current session. */
export async function resumeAutomatically(): Promise<void> {
  if (!(await resumeEnabled())) return;
  const session = await raycastSession();
  const mayResume = async () =>
    (await resumeEnabled()) && (await LocalStorage.getItem<number>(stoppedSessionKey)) !== session;
  try {
    await sendWorker({ operation: "status" }, true, mayResume);
  } catch (error) {
    if (!(error instanceof ResumeSuspended)) throw error;
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
