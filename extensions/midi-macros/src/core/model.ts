export interface PortRef {
  uniqueId: number; // CoreMIDI unique ID: signed, can be negative
  displayName: string;
}

export interface Device {
  id: string;
  name: string;
  port: PortRef;
  channel: number; // 1-16
  programBase: 0 | 1; // number the hardware shows for its first program
  bankSelect: "none" | "cc0" | "cc32" | "both";
  transport: TransportProfile;
}

export type TransportAction = "play" | "stop" | "continue" | "record";

export type TransportProfile =
  | { type: "none" }
  | { type: "realtime" } // Start, Stop, Continue
  | { type: "mmc"; deviceId: number } // 0-127, where 127 addresses all devices
  | { type: "custom"; actions: Partial<Record<TransportAction, ChannelMessage>> };

export type ChannelMessage =
  | { type: "cc"; controller: number; value: number }
  | { type: "note"; note: number; velocity: number; durationMs: number }
  | { type: "program"; program: number; bank?: number };

export type Step =
  | { type: "message"; deviceId: string; message: ChannelMessage }
  | { type: "transport"; deviceId: string; action: TransportAction }
  | { type: "raw"; deviceId: string; hex: string } // includes SysEx
  | { type: "wait"; ms: number };

export interface Preset {
  id: string;
  name: string;
  tags: string[];
  pinned: boolean;
  steps: Step[];
}
