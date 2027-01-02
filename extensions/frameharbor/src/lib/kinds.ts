import { Color, Icon } from "@raycast/api";
import type { Kind } from "../cli/documents";

export const KINDS: Record<Kind, { label: string; icon: Icon; color: Color }> = {
  raw: { label: "Raw", icon: Icon.Camera, color: Color.Orange },
  photo: { label: "Photo", icon: Icon.Image, color: Color.Blue },
  video: { label: "Video", icon: Icon.Video, color: Color.Purple },
  audio: { label: "Audio", icon: Icon.Waveform, color: Color.Green },
  sidecar: { label: "Sidecar", icon: Icon.Paperclip, color: Color.SecondaryText },
  other: { label: "Other", icon: Icon.Document, color: Color.SecondaryText },
};
