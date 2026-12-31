// The text format every collector script prints, and the reader that splits it into sections. Pure.
//
//   @@frame 1
//   @mem
//   ...command output, unchanged...
//   @df
//   ...
//   @@end
//
// Only complete frames are handed on, so a dropped connection can never produce a half-read sample.

export type Frame = { index: number; sections: Map<string, string> };

/** Anything longer than this without an `@@end` is not our script talking. */
const MAX_FRAME_LINES = 20_000;

export class FrameReader {
  private index: number | undefined;
  private section: string | undefined;
  private lines = new Map<string, string[]>();
  private count = 0;

  /** Feed one line at a time. Returns a frame when the line completes one. */
  push(line: string): Frame | undefined {
    const text = line.endsWith("\r") ? line.slice(0, -1) : line;
    const start = /^@@frame (\d+)$/.exec(text);
    if (start) {
      this.reset();
      this.index = Number(start[1]);
      return undefined;
    }
    if (this.index === undefined) return undefined;
    if (text === "@@end") {
      const frame = {
        index: this.index,
        sections: new Map([...this.lines].map(([name, body]) => [name, body.join("\n")])),
      };
      this.reset();
      return frame;
    }
    if (++this.count > MAX_FRAME_LINES) {
      this.reset();
      return undefined;
    }
    const section = /^@([a-z][a-z0-9_]*)$/.exec(text);
    if (section) {
      this.section = section[1];
      if (!this.lines.has(this.section)) this.lines.set(this.section, []);
    } else if (this.section) this.lines.get(this.section)?.push(text);
    return undefined;
  }

  private reset() {
    this.index = undefined;
    this.section = undefined;
    this.lines = new Map();
    this.count = 0;
  }
}

/** Splits a whole recording, for tests and one-shot reads. */
export function readFrames(text: string): Frame[] {
  const reader = new FrameReader();
  return text.split("\n").flatMap((line) => reader.push(line) ?? []);
}
