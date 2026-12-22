import { Icon } from "@raycast/api";
import { Switches } from "./types";

/** SoundBar's switches, each with the word the command takes for it and what it does. */
export const SWITCHES: { key: keyof Switches; word: string; title: string; text: string; icon: Icon }[] = [
  {
    key: "night_mode",
    word: "night",
    title: "Night Mode",
    text: "Quiet passages up and loud ones down, in every app",
    icon: Icon.Moon,
  },
  {
    key: "loudness_match",
    word: "loudness",
    title: "Loudness Match",
    text: "Every app at the same loudness",
    icon: Icon.Gauge,
  },
  {
    key: "lower_during_calls",
    word: "calls",
    title: "Lower Apps During Calls",
    text: "Other apps get quieter while an app uses the microphone",
    icon: Icon.Phone,
  },
  {
    key: "pause_music",
    word: "pause-music",
    title: "Pause Music for Other Sound",
    text: "The music pauses while a video or a call plays, and comes back after",
    icon: Icon.Pause,
  },
  {
    key: "media_keys",
    word: "media-keys",
    title: "Media Keys for Music",
    text: "Play, next and previous go to your music app, not a browser tab",
    icon: Icon.Music,
  },
  {
    key: "speaker_boost",
    word: "speaker-boost",
    title: "Boost the Speakers",
    text: "More bass and presence, made for a laptop’s own speakers",
    icon: Icon.SpeakerHigh,
  },
];
