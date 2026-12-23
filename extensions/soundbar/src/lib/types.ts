// The answers of `soundbar <command> --json`, as the app sends them (SoundBar's Engine/Sources/
// SoundBarWire/Wire.swift and Model/Control.swift). Field names are a promise once shipped: the app
// adds fields and never renames them, so every field here may be missing in an older SoundBar.

export interface AppSound {
  /** The app's bundle identifier: the name every command takes first. */
  id: string;
  name: string;
  /** 0 to 200: 100 is the app as it plays without SoundBar. */
  volume_percent: number;
  muted: boolean;
  /** Playing sound right now, not only holding it open. */
  playing: boolean;
  /** An equalizer preset's name, a saved curve's, or null when the equalizer is off. */
  equalizer: string | null;
  /** The devices this app alone plays on; empty when it follows the Mac's output. */
  outputs: string[];
  /** -1 (left) to 1 (right). */
  balance?: number;
  channels?: "stereo" | "mono" | "swapped";
  on_call?: boolean;
}

export interface Switches {
  night_mode: boolean;
  loudness_match: boolean;
  lower_during_calls: boolean;
  pause_music: boolean;
  media_keys: boolean;
  speaker_boost: boolean;
}

/** The song SoundBar shows. Everything after `app` is sent by SoundBar 1.4.1 and later. */
export interface Song {
  title: string;
  artist: string | null;
  /** The name of the app playing it. */
  app: string;
  /** That app's bundle identifier. */
  app_id?: string;
  /** What the app's play button shows. */
  playing?: boolean;
  /** Where the song was when SoundBar answered; null when the app doesn't say. */
  position_seconds?: number | null;
  /** Null for a stream, or when the app doesn't say. */
  duration_seconds?: number | null;
  /** The cover as a JPEG file SoundBar wrote, or null. The path changes with the cover. */
  artwork_path?: string | null;
}

export interface Status {
  apps: AppSound[];
  /** `devices` lists the members when the Mac plays on several at once. */
  output: { device: string | null; devices: string[]; volume_percent: number | null; muted: boolean };
  input: { device: string | null; volume_percent: number | null; muted: boolean };
  song: Song | null;
  /** The apps on a call, and how far the others are lowered for it. */
  call: { apps: string[]; others_lowered_to_percent: number | null } | null;
  everything_muted: boolean;
  sleep_timer_minutes_left: number | null;
  switches: Switches;
  measured_at?: string;
}

export interface Battery {
  percent?: number | null;
  left_percent?: number | null;
  right_percent?: number | null;
  case_percent?: number | null;
}

export interface OutputDevice {
  name: string;
  is_mac_output: boolean;
  volume_percent: number | null;
  muted: boolean;
  /** built-in, Bluetooth, USB, HDMI, DisplayPort, Thunderbolt, AirPlay, virtual, group, iPhone or other. */
  connection: string;
  battery: Battery | null;
}

export interface InputDevice {
  name: string;
  is_mac_input: boolean;
  connection: string;
}

export interface Devices {
  outputs: OutputDevice[];
  inputs: InputDevice[];
}

export interface Profile {
  name: string;
  /** What applies it by itself, in words: "when AirPods Pro connects", "while zoom.us is open", "from 22:00 to 07:00". */
  applies_when: string[];
}

export interface Profiles {
  profiles: Profile[];
  equalizer_presets: string[];
}

/** What a change answers: what SoundBar did, in a sentence. */
export interface Done {
  message?: string;
}
