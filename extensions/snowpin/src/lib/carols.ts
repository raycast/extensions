import { environment } from "@raycast/api";
import { execFile, spawn } from "child_process";
import fs from "fs";
import path from "path";

// Public-domain melodies, same encoding as the Chrome extension: NOTE/beats, R = rest.
export const CAROLS: Record<string, { title: string; bpm: number; notes: string }> = {
  jingle: {
    title: "Jingle Bells",
    bpm: 200,
    notes:
      "E4/1 E4/1 E4/2 E4/1 E4/1 E4/2 E4/1 G4/1 C4/1.5 D4/0.5 E4/4 " +
      "F4/1 F4/1 F4/1.5 F4/0.5 F4/1 E4/1 E4/1 E4/0.5 E4/0.5 E4/1 D4/1 D4/1 E4/1 D4/2 G4/2 " +
      "E4/1 E4/1 E4/2 E4/1 E4/1 E4/2 E4/1 G4/1 C4/1.5 D4/0.5 E4/4 " +
      "F4/1 F4/1 F4/1.5 F4/0.5 F4/1 E4/1 E4/1 E4/0.5 E4/0.5 G4/1 G4/1 F4/1 D4/1 C4/4",
  },
  silent: {
    title: "Silent Night",
    bpm: 100,
    notes:
      "G4/1.5 A4/0.5 G4/1 E4/3 G4/1.5 A4/0.5 G4/1 E4/3 D5/2 D5/1 B4/3 C5/2 C5/1 G4/3 " +
      "A4/2 A4/1 C5/1.5 B4/0.5 A4/1 G4/1.5 A4/0.5 G4/1 E4/3 A4/2 A4/1 C5/1.5 B4/0.5 A4/1 " +
      "G4/1.5 A4/0.5 G4/1 E4/3 D5/2 D5/1 F5/1.5 D5/0.5 B4/1 C5/3 E5/3 " +
      "C5/1 G4/1 E4/1 G4/1.5 F4/0.5 D4/1 C4/6",
  },
  deck: {
    title: "Deck the Halls",
    bpm: 150,
    notes:
      "G4/1.5 F4/0.5 E4/1 D4/1 C4/1 D4/1 E4/1 C4/1 D4/0.5 E4/0.5 F4/0.5 D4/0.5 E4/1.5 D4/0.5 C4/1 B3/1 C4/2 R/2 " +
      "G4/1.5 F4/0.5 E4/1 D4/1 C4/1 D4/1 E4/1 C4/1 D4/0.5 E4/0.5 F4/0.5 D4/0.5 E4/1.5 D4/0.5 C4/1 B3/1 C4/2 R/2 " +
      "D4/1.5 E4/0.5 F4/1 D4/1 E4/1.5 F4/0.5 G4/1 D4/1 E4/0.5 F#4/0.5 G4/1 A4/0.5 B4/0.5 C5/1 B4/1 A4/1 G4/2 R/2 " +
      "G4/1.5 F4/0.5 E4/1 D4/1 C4/1 D4/1 E4/1 C4/1 A4/0.5 A4/0.5 A4/0.5 A4/0.5 G4/1.5 F4/0.5 E4/1 D4/1 C4/3",
  },
  wish: {
    title: "We Wish You a Merry Christmas",
    bpm: 170,
    notes:
      "C4/1 F4/1 F4/0.5 G4/0.5 F4/0.5 E4/0.5 D4/1 D4/1 D4/1 G4/1 G4/0.5 A4/0.5 G4/0.5 F4/0.5 " +
      "E4/1 C4/1 C4/1 A4/1 A4/0.5 Bb4/0.5 A4/0.5 G4/0.5 F4/1 D4/1 C4/0.5 C4/0.5 D4/1 G4/1 E4/1 F4/3",
  },
};

const SEMI: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function freqOf(n: string): number {
  const m = /^([A-G])([#b]?)(\d)$/.exec(n);
  if (!m) return 0;
  const midi = 12 * (+m[3] + 1) + SEMI[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Renders a melody as a 16-bit mono WAV with a soft music-box timbre.
export function renderWav(notes: string, bpm: number, rate = 22050): Buffer {
  const beat = 60 / bpm;
  const events: { f: number; t: number; d: number }[] = [];
  let t = 0.1;
  for (const tok of notes.trim().split(/\s+/)) {
    const [n, b] = tok.split("/");
    const d = parseFloat(b) * beat;
    if (n !== "R") events.push({ f: freqOf(n), t, d });
    t += d;
  }
  const total = Math.ceil((t + 1.5) * rate);
  const mix = new Float32Array(total);
  for (const e of events) {
    const start = Math.floor(e.t * rate);
    const len = Math.min(total - start, Math.floor(Math.max(0.6, e.d * 1.6) * rate));
    for (let i = 0; i < len; i++) {
      const s = i / rate;
      const env = Math.min(1, s / 0.004) * Math.exp(-s * 3.2);
      const w = 2 * Math.PI * e.f * s;
      mix[start + i] +=
        env *
        (0.6 * Math.sin(w) + 0.22 * Math.sin(2 * w) * Math.exp(-s * 6) + 0.08 * Math.sin(3.01 * w) * Math.exp(-s * 10));
    }
  }
  const buf = Buffer.alloc(44 + total * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + total * 2, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(total * 2, 40);
  for (let i = 0; i < total; i++) buf.writeInt16LE(Math.max(-1, Math.min(1, mix[i] * 0.5)) * 32767, 44 + i * 2);
  return buf;
}

function wavPath(key: string): string {
  const dir = environment.supportPath;
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `carol-${key}.wav`);
  if (!fs.existsSync(file)) fs.writeFileSync(file, renderWav(CAROLS[key].notes, CAROLS[key].bpm));
  return file;
}

// afplay keeps playing after Raycast closes the command.
export function playCarol(key: string): void {
  stopCarols();
  const p = spawn("/usr/bin/afplay", [wavPath(key)], { detached: true, stdio: "ignore" });
  p.unref();
}

export function stopCarols(): void {
  execFile("/usr/bin/pkill", ["-f", "afplay .*carol-[a-z]+\\.wav"], () => undefined);
}
