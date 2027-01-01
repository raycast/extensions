import { addCustom, refreshMenuBar } from "../lib";

type Input = {
  /** Kebab-case id, unique, not one of the built-in style ids */
  id: string;
  /** Name of the style, at most 20 characters */
  label: string;
  /** One sentence on how it sounds */
  desc: string;
  /** MIDI note 30-64 of the low pad */
  root: number;
  /** Semitone offsets separated by spaces, e.g. "0 2 3 5 7 8 10" */
  scale: string;
  /** Scale-degree indexes the chords walk through, e.g. "0 5 3 6" */
  prog: string;
  /** Seconds per chord, 3-20 */
  chord: number;
  /** Pad brightness in Hz, 500-3500 */
  cutoff: number;
  /** Pad level 0-1 */
  pad: number;
  /** Pad waveform */
  wave: "sine" | "triangle" | "sawtooth" | "square";
  /** 0-0.4, chance of a high echoing ping each beat */
  ping: number;
  /** 1-3, octaves above root for pings */
  pingOct: number;
  /** Plucked notes, 0-0.6 */
  pluck: number;
  /** Bells, 0-0.3 */
  bell: number;
  /** Bass level 0-1 */
  bass: number;
  /** 0-0.6, a wind or sea bed */
  noise: number;
  /** Hz 300-4000: low sounds like sea, high like hiss */
  noiseCut: number;
  /** 0-0.4, a soft hand drum */
  drum: number;
  /** Reverb 0-1 */
  wet: number;
  /** Echo seconds 0.2-1.2 */
  delay: number;
  /** Echo feedback 0-0.7 */
  fb: number;
  /** Seconds per beat 0.3-1.5 */
  beat: number;
  /** Noise color: white for bright hiss, pink for rain or rushing air, brown for a deep roar or surf, mix for the default blend */
  ncol: "white" | "pink" | "brown" | "mix";
};

/**
 * Create a new ambient music style from a description of a mood, save it under Yours and start playing it.
 */
export default async function tool(input: Input) {
  const made = addCustom(input);
  await refreshMenuBar();
  return { id: made.style.id, label: made.style.label, desc: made.style.desc, playing: true };
}
