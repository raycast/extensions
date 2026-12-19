// Reads what aerender prints while it renders. Kept free of Raycast and Node imports so it can be tested on its own.
//
// The lines it looks for, as aerender writes them:
//   PROGRESS:  11/10/2026 12:00:01 PM: Starting composition “Main Comp”.
//   PROGRESS:  Duration: 0:00:10:00
//   PROGRESS:  Frame Rate: 30.00 (comp)
//   PROGRESS:  Output To: /Users/vigs/Renders/Main Comp.mov
//   PROGRESS:  0:00:01:05 (36): 0 Seconds
//   PROGRESS:  11/10/2026 12:00:12 PM: Finished composition “Main Comp”.
//   PROGRESS:  Total Time Elapsed: 12 Seconds

export type CompProgress = {
  name: string;
  /** Frames rendered so far. */
  frame: number;
  /** Total frames, when aerender has said how long the comp is. */
  total: number | null;
  outputs: string[];
  finished: boolean;
};

export type LogSummary = {
  comps: CompProgress[];
  /** The comp being rendered now, or the last one. */
  current: CompProgress | null;
  /** aerender's own "Total Time Elapsed" line, which it only prints at the end. */
  finished: boolean;
  /**
   * aerender reported that the render didn't work. It can still exit with 0 then, for example
   * when footage is missing, so this is checked on its own.
   */
  failed: boolean;
  /** The most telling error, for showing on its own. */
  error: string | null;
  /** Lines that look like errors. */
  errors: string[];
};

const COMP_START = /Starting composition\s+[“"](.+?)[”"]/;
const COMP_END = /Finished composition\s+[“"](.+?)[”"]/;
const DURATION = /PROGRESS:\s+Duration:\s+(\d+)[:;](\d+)[:;](\d+)[:;](\d+)/;
const FRAME_RATE = /PROGRESS:\s+Frame Rate:\s+([\d.]+)/;
const OUTPUT = /PROGRESS:\s+Output To:\s+(.+?)\s*$/;
const FRAME = /PROGRESS:\s+\d+[:;]\d+[:;]\d+[:;]\d+\s+\((\d+)\)/;
const TOTAL_TIME = /Total Time Elapsed/;
const ERROR = /\b(error|errors|unable to|failed)\b/i;
// Lines that mean the render itself failed, as opposed to a warning it rendered through.
const FAILURE =
  /unexpected error occurred while (exporting|rendering)|Unable to Render|aerender ERROR|logged \d+ errors?|Error Code: \d+/i;
// "…logged 7 errors, please check log. First error was “error: Unable to Render: File Not Found /x.mov”"
const FIRST_ERROR = /First error was\s+[“"](?:error:\s*)?(.+?)[”"]?\s*$/i;

/** Turns an h:m:s:f duration into a frame count at the given frame rate. */
export function durationToFrames([h, m, s, f]: number[], fps: number): number {
  return Math.round((h * 3600 + m * 60 + s) * fps) + f;
}

type Comp = CompProgress & { duration: number[] | null; fps: number | null };

/**
 * aerender's log isn't always in order: its own lines are written when it exits, and a failing render
 * can split After Effects' lines around the error. So details are kept with the comp whose
 * "Starting composition" came before them, and totals are worked out at the end.
 */
export function summarize(log: string): LogSummary {
  const comps: Comp[] = [];
  const errors: string[] = [];
  let finished = false;
  let failed = false;
  let firstError: string | null = null;

  const current = () => {
    if (comps.length === 0)
      comps.push({ name: "", frame: 0, total: null, outputs: [], finished: false, duration: null, fps: null });
    return comps[comps.length - 1];
  };

  for (const line of log.split(/\r?\n/)) {
    let m: RegExpMatchArray | null;

    if ((m = line.match(COMP_START))) {
      comps.push({ name: m[1], frame: 0, total: null, outputs: [], finished: false, duration: null, fps: null });
    } else if ((m = line.match(COMP_END))) {
      current().finished = true;
    } else if ((m = line.match(DURATION))) {
      current().duration = m.slice(1, 5).map(Number);
    } else if ((m = line.match(FRAME_RATE))) {
      current().fps = Number(m[1]);
    } else if ((m = line.match(OUTPUT))) {
      current().outputs.push(m[1]);
    } else if ((m = line.match(FRAME))) {
      const comp = current();
      comp.frame = Math.max(comp.frame, Number(m[1]));
    } else if (TOTAL_TIME.test(line)) {
      finished = true;
    } else if (line.trim() && (ERROR.test(line) || FAILURE.test(line))) {
      errors.push(clean(line));
    }

    if (FAILURE.test(line)) failed = true;
    if (!firstError && (m = line.match(FIRST_ERROR))) firstError = m[1].trim();
  }

  const done: CompProgress[] = comps.map(({ duration, fps, ...comp }) => {
    const total = duration && fps ? durationToFrames(duration, fps) : null;
    // A comp that finished cleanly rendered all its frames, even if the last frame line was missed.
    const frame = comp.finished && !failed && total !== null ? total : comp.frame;
    return { ...comp, total, frame };
  });

  const error =
    firstError ??
    errors.find((e) => /Unable to Render/i.test(e)) ??
    errors.find((e) => FAILURE.test(e)) ??
    errors[0] ??
    null;

  return {
    comps: done,
    current: done.length ? done[done.length - 1] : null,
    finished,
    failed,
    error,
    errors,
  };
}

/** A log line without aerender's "PROGRESS:" or "WARNING:" label. */
const clean = (line: string) => line.replace(/^(PROGRESS|WARNING|INFO|ERROR):\s*/, "").trim();

// aerender's own lines that it writes when it exits, so they'd end up last and push out what matters.
const NOISE = /^(aerender version\b|PROGRESS:\s*Launching After Effects)/;

/** The last few meaningful lines of the log, for showing in the progress view. */
export function tail(log: string, lines = 12): string {
  return log
    .split(/\r?\n/)
    .filter((line) => !NOISE.test(line))
    .map(clean)
    .filter(Boolean)
    .slice(-lines)
    .join("\n");
}
