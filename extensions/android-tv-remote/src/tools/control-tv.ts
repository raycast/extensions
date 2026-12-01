import { Action, Tool } from "@raycast/api";
import { resolveRequestedTv } from "../core/device-registry";
import { dispatchQuickRemoteAction, fetchRichTvStatus, setTvMutedState } from "../core/router";
import { CastV2Client } from "../protocols/cast-v2/cast-client";
import { RemoteActionName } from "../protocols/remote-v2/keycodes";

type Input = {
  /**
   * Remote action to perform on the Android TV.
   * Prefer discrete `play`, `pause`, `mute`, `unmute`, `wakeup`, or `sleep` instead of toggles when intent is explicit.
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
    | "toggle_mute"
    | "up"
    | "down"
    | "left"
    | "right"
    | "select"
    | "back"
    | "home"
    | "captions"
    | "tv_input"
    | "settings"
    | "wakeup"
    | "sleep";
  /**
   * Exact volume percentage (0–100) when action is `set_volume_percent`, or whole-number step count (1–10) for repeated D-pad/volume steps.
   */
  value?: number;
  /**
   * Optional name of the paired Android TV to target. Defaults to the active TV.
   */
  tvName?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  if (input.action !== "sleep" && input.action !== "stop") {
    return undefined;
  }
  const target = await resolveRequestedTv(input.tvName);
  const { snapshot } = await fetchRichTvStatus(target);

  if (input.action === "sleep") {
    return {
      style: snapshot.playerState === "PLAYING" ? Action.Style.Destructive : Action.Style.Regular,
      message:
        snapshot.playerState === "PLAYING"
          ? `${target.name} is currently playing "${snapshot.mediaTitle ?? snapshot.appName ?? "media"}". Put it to sleep?`
          : `Put ${target.name} into sleep/standby?`,
      info: [
        { name: "TV", value: target.name },
        { name: "Action", value: "Sleep / Standby" },
      ],
    };
  }

  if (snapshot.playerState === "PLAYING") {
    return {
      style: Action.Style.Destructive,
      message: `Stop active playback on ${target.name}?`,
      info: [
        { name: "TV", value: target.name },
        { name: "Action", value: "Stop Playback" },
      ],
    };
  }
  return undefined;
};

export default async function tool(input: Input) {
  const target = await resolveRequestedTv(input.tvName);

  if (input.action === "set_volume_percent") {
    const rawVal = input.value ?? 30;
    if (!Number.isFinite(rawVal)) {
      throw new Error("Volume percentage 'value' must be a finite number between 0 and 100.");
    }
    const pct = Math.max(0, Math.min(100, Math.round(rawVal)));
    const cast = new CastV2Client(target.endpoints.ip, target.endpoints.castPort);
    try {
      await cast.setVolume(pct / 100);
      return JSON.stringify({ ok: true, tvName: target.name, action: "set_volume_percent", volumePercent: pct });
    } finally {
      cast.disconnect();
    }
  }

  if (input.action === "mute" || input.action === "unmute") {
    const desiredMuted = input.action === "mute";
    const res = await setTvMutedState(target, desiredMuted);
    return JSON.stringify({
      ok: true,
      tvName: res.tv.name,
      muted: desiredMuted,
      method: res.method,
    });
  }

  if (input.action === "toggle_mute") {
    const res = await dispatchQuickRemoteAction("mute", target);
    return JSON.stringify({
      ok: true,
      tvName: res.tv.name,
      action: "toggle_mute",
    });
  }

  if (input.value !== undefined && (!Number.isInteger(input.value) || input.value < 1 || input.value > 10)) {
    throw new Error("Step count 'value' must be a whole number between 1 and 10.");
  }

  const repeat = input.value ?? 1;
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
