import { Action, Tool } from "@raycast/api";
import { listPairedTvs, resolveActiveTv } from "../core/device-registry";
import { dispatchQuickRemoteAction, fetchRichTvStatus } from "../core/router";
import { CastV2Client } from "../protocols/cast-v2/cast-client";
import { RemoteActionName } from "../protocols/remote-v2/keycodes";

type Input = {
  /**
   * Remote action to perform on the Android TV.
   * Prefer discrete `play`, `pause`, `wakeup`, or `sleep` instead of toggles when intent is explicit.
   */
  action:
    | "play"
    | "pause"
    | "play_pause"
    | "stop"
    | "next"
    | "previous"
    | "rewind"
    | "fast_forward"
    | "volume_up"
    | "volume_down"
    | "set_volume_percent"
    | "mute"
    | "unmute"
    | "up"
    | "down"
    | "left"
    | "right"
    | "select"
    | "back"
    | "home"
    | "captions"
    | "tv_input"
    | "wakeup"
    | "sleep";
  /**
   * Exact volume percentage (0–100) when action is `set_volume_percent`, or step count (1–10) for repeated D-pad/volume steps.
   */
  value?: number;
  /**
   * Optional name of the paired Android TV to target. Defaults to the active TV.
   */
  tvName?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  if (input.action !== "sleep") {
    return undefined;
  }
  const all = await listPairedTvs();
  const active = await resolveActiveTv();
  const target =
    (input.tvName ? all.find((t) => t.name.toLowerCase().includes(input.tvName!.toLowerCase())) : undefined) ?? active;
  if (!target) return undefined;

  const { snapshot } = await fetchRichTvStatus(target);
  if (snapshot.playerState === "PLAYING") {
    return {
      style: Action.Style.Destructive,
      message: `${target.name} is currently playing "${snapshot.mediaTitle ?? snapshot.appName ?? "media"}". Put it to sleep?`,
      info: [
        { name: "TV", value: target.name },
        { name: "Action", value: "Sleep / Standby" },
      ],
    };
  }
  return undefined;
};

export default async function tool(input: Input) {
  const [all, active] = await Promise.all([listPairedTvs(), resolveActiveTv()]);
  const target =
    (input.tvName ? all.find((t) => t.name.toLowerCase().includes(input.tvName!.toLowerCase())) : undefined) ?? active;

  if (!target) {
    throw new Error("No Android TV is paired yet.");
  }

  if (input.action === "set_volume_percent") {
    const pct = Math.max(0, Math.min(100, input.value ?? 30));
    const cast = new CastV2Client(target.endpoints.ip, target.endpoints.castPort);
    try {
      await cast.setVolume(pct / 100);
      return JSON.stringify({ ok: true, tvName: target.name, action: "set_volume_percent", volumePercent: pct });
    } finally {
      cast.disconnect();
    }
  }

  if (input.action === "unmute") {
    const cast = new CastV2Client(target.endpoints.ip, target.endpoints.castPort);
    try {
      await cast.setMuted(false);
      return JSON.stringify({ ok: true, tvName: target.name, muted: false });
    } catch {
      await dispatchQuickRemoteAction("mute", target);
      return JSON.stringify({ ok: true, tvName: target.name, action: "mute_toggled" });
    } finally {
      cast.disconnect();
    }
  }

  const repeat = Math.min(Math.max(input.value ?? 1, 1), 10);
  const mappedAction = input.action as RemoteActionName;
  for (let i = 0; i < repeat; i++) {
    await dispatchQuickRemoteAction(mappedAction, target);
  }

  return JSON.stringify({
    ok: true,
    tvName: target.name,
    action: input.action,
    repeatCount: repeat,
  });
}
