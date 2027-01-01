import { randomUUID } from "node:crypto";

export type Action = "toggle" | "show" | "hide" | "preview" | "enable-auto" | "disable-auto" | "status";

export interface Snapshot {
  revision: string;
  pinned: boolean;
  autoShow: boolean;
  durationMs: number;
}

export interface LensStatus {
  pinned: boolean;
  until?: number;
  autoShow: boolean;
  durationMs: number;
}

export interface Preview {
  id: string;
  revision: string;
  until: number;
}

export interface Controller {
  read(): Snapshot;
  send(flags: string[], confirmed: (state: Snapshot) => boolean): Promise<Snapshot>;
  pending(): Preview | undefined;
  save(preview?: Preview): void;
  schedule(id: string, seconds: number): Promise<void>;
}

function seconds(value: string, max: number) {
  const match = /^([1-9][0-9]{0,3})s?$/i.exec(value.trim());
  if (!match || Number(match[1]) > max) throw new Error(`Enter a whole number of seconds from 1 to ${max}.`);
  return Number(match[1]);
}

// The worker serializes all commands, including expiration. Never toggle on the strength
// of a saved timer alone. A pin, a restart or an external settings change supersedes it.
export async function control(device: Controller, action: Action | "expire", value = ""): Promise<string> {
  const pending = device.pending();
  if (action === "expire" && pending?.id !== value) return "";

  const initial = device.read();
  const active = initial.pinned && pending?.revision === initial.revision ? pending : undefined;
  const toggle = () => device.send(["--toggle-lens"], (next) => next.pinned !== initial.pinned);

  switch (action) {
    case "expire":
      if (active) await toggle();
      device.save();
      return "";

    case "status":
      return JSON.stringify({
        pinned: initial.pinned,
        until: active?.until,
        autoShow: initial.autoShow,
        durationMs: initial.durationMs,
      } satisfies LensStatus);

    case "show":
    case "hide":
    case "toggle": {
      const shouldPin = action === "toggle" ? !initial.pinned : action === "show";
      if (shouldPin !== initial.pinned) await toggle();
      device.save();
      return shouldPin ? "Layer Lens pinned" : "Layer Lens unpinned";
    }

    case "enable-auto":
    case "disable-auto": {
      const enable = action === "enable-auto";
      const ms = enable && value.trim() ? seconds(value, 10) * 1000 : initial.durationMs;
      const flags = [`--lens-auto-show=${enable ? "on" : "off"}`];
      if (ms !== initial.durationMs) flags.unshift(`--lens-display-time=${ms / 1000}`);
      if (initial.autoShow !== enable || initial.durationMs !== ms) {
        const updated = await device.send(flags, (next) => next.autoShow === enable && next.durationMs === ms);
        if (active) device.save({ ...active, revision: updated.revision });
      }
      if (!enable) return "Layer Lens auto-show off";
      const hint = initial.pinned && !active ? " · Hide Layer Lens to unpin" : "";
      return `Auto-show on · Up to ${ms / 1000}s${hint}`;
    }

    case "preview": {
      const duration = seconds(value.trim() || "10", 3600);
      if (initial.pinned && !active) return "Layer Lens is already pinned";
      const shown = initial.pinned ? initial : await toggle();
      const id = randomUUID();
      try {
        await device.schedule(id, duration);
        device.save({ id, revision: shown.revision, until: Date.now() + duration * 1000 });
      } catch {
        // If scheduling failed, undo only the pin we just made.
        if (!initial.pinned && device.read().revision === shown.revision) {
          await device.send(["--toggle-lens"], (next) => !next.pinned);
        }
        throw new Error("Could not start the Layer Lens timer.");
      }
      return `Layer Lens · ${duration}s preview`;
    }

    default:
      throw new Error("Unknown Layer Lens command.");
  }
}
