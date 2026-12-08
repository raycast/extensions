export type SoundId = "click" | "wood" | "cowbell" | "rock" | "pop" | "funk" | "shuffle";
export type Subdivision = 1 | 2 | 3 | 4;

export interface MetronomeConfig {
  playing: boolean;
  bpm: number;
  beats: number;
  sound: SoundId;
  subdivision: Subdivision;
  volume: number;
}

/** Written by the engine on every beat: the anchor used to follow the bar on screen. */
export interface EngineStatus {
  pid: number;
  startedAt: number;
  anchorAt: number;
  anchorBeat: number;
  anchorAbs: number;
  beats: number;
  beatMs: number;
  bpm: number;
}

export const MIN_BPM = 30;
export const MAX_BPM = 300;

export const DEFAULT_CONFIG: MetronomeConfig = {
  playing: false,
  bpm: 90,
  beats: 4,
  sound: "click",
  subdivision: 1,
  volume: 70,
};

export const SOUNDS: { id: SoundId; title: string; drums: boolean }[] = [
  { id: "click", title: "Click", drums: false },
  { id: "wood", title: "Wood Block", drums: false },
  { id: "cowbell", title: "Cowbell", drums: false },
  { id: "rock", title: "Rock Drums", drums: true },
  { id: "pop", title: "Pop Drums", drums: true },
  { id: "funk", title: "Funk Drums", drums: true },
  { id: "shuffle", title: "Shuffle Drums", drums: true },
];

export const SUBDIVISIONS: { value: Subdivision; title: string }[] = [
  { value: 1, title: "Quarter Notes" },
  { value: 2, title: "Eighth Notes" },
  { value: 3, title: "Triplets" },
  { value: 4, title: "Sixteenth Notes" },
];

export const METERS = [1, 2, 3, 4, 5, 6, 7];

export const PRESET_TEMPOS = [60, 70, 80, 90, 100, 110, 120, 140, 160, 180];

export function clampBpm(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_CONFIG.bpm;
  return Math.round(Math.min(MAX_BPM, Math.max(MIN_BPM, value)));
}

export function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_CONFIG.volume;
  return Math.round(Math.min(100, Math.max(0, value)));
}

export function sanitizeConfig(raw: unknown): MetronomeConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const sound = SOUNDS.find((s) => s.id === r.sound)?.id;
  const subdivision = SUBDIVISIONS.find((s) => s.value === r.subdivision)?.value;
  const beats = Number(r.beats);
  return {
    playing: r.playing === true,
    bpm: clampBpm(Number(r.bpm ?? DEFAULT_CONFIG.bpm)),
    beats: METERS.includes(beats) ? beats : DEFAULT_CONFIG.beats,
    sound: sound ?? DEFAULT_CONFIG.sound,
    subdivision: subdivision ?? DEFAULT_CONFIG.subdivision,
    volume: clampVolume(Number(r.volume ?? DEFAULT_CONFIG.volume)),
  };
}

export function soundOf(id: SoundId) {
  return SOUNDS.find((s) => s.id === id) ?? SOUNDS[0];
}

export function meterLabel(beats: number): string {
  return beats === 1 ? "No Accent" : `${beats}/4`;
}

/** Classical tempo markings, to put the BPM in context. */
export function tempoName(bpm: number): string {
  if (bpm < 60) return "Largo";
  if (bpm < 66) return "Larghetto";
  if (bpm < 76) return "Adagio";
  if (bpm < 108) return "Andante";
  if (bpm < 120) return "Moderato";
  if (bpm < 156) return "Allegro";
  if (bpm < 176) return "Vivace";
  if (bpm < 200) return "Presto";
  return "Prestissimo";
}

export const TAP_RESET_MS = 2000;
const TAP_MEMORY = 6;

/** Tap tempo: average of the latest intervals, reset after a 2 s pause. */
export function registerTap(taps: number[], now: number): { taps: number[]; bpm?: number } {
  const last = taps[taps.length - 1];
  const next = last !== undefined && now - last < TAP_RESET_MS ? [...taps, now].slice(-TAP_MEMORY) : [now];
  if (next.length < 2) return { taps: next };
  const average = (next[next.length - 1] - next[0]) / (next.length - 1);
  return { taps: next, bpm: clampBpm(60000 / average) };
}

/** Current beat from the engine's latest anchor (null before the first beat). */
export function beatAt(status: EngineStatus, now: number): { beat: number; abs: number } | null {
  if (!(status.beatMs > 0) || status.beats < 1) return null;
  const offset = Math.floor((now - status.anchorAt) / status.beatMs);
  const abs = status.anchorAbs + offset;
  if (abs < 0) return null;
  const beat = (((status.anchorBeat + offset) % status.beats) + status.beats) % status.beats;
  return { beat, abs };
}
