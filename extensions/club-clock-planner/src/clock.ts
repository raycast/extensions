export type Inputs = {
  start: string;
  rounds: string;
  base: string;
  bonus: string;
  mode: string;
  moves: string;
  pause: string;
  buffer: string;
  closing: string;
};

function whole(label: string, value: string, min: number, max: number) {
  if (
    typeof value !== "string" ||
    !/^[0-9]{1,5}$/.test(value.trim()) ||
    Number(value) < min ||
    Number(value) > max
  ) {
    throw new Error(
      label + " must be a whole number from " + min + " to " + max,
    );
  }
  return Number(value);
}

function parseClock(value: string) {
  const match =
    typeof value === "string" &&
    /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  if (!match) throw new Error("Enter a 24-hour time such as 09:30 or 18:00");
  return Number(match[1]) * 3600 + Number(match[2]) * 60;
}

function two(v: number) {
  return String(v).padStart(2, "0");
}

export function at(seconds: number) {
  const day = Math.floor(seconds / 86400);
  return (
    [
      Math.floor(seconds / 3600) % 24,
      Math.floor(seconds / 60) % 60,
      seconds % 60,
    ]
      .map(two)
      .join(":") + (day ? " (+" + day + "d)" : "")
  );
}

export function span(n: number) {
  return (
    Math.floor(n / 3600) +
    "h " +
    two(Math.floor(n / 60) % 60) +
    "m " +
    two(n % 60) +
    "s"
  );
}

export function makePlan(input: Inputs) {
  const start = parseClock(input.start);
  const rounds = whole("Rounds", input.rounds, 1, 24);
  const perSide = whole("Base minutes", input.base, 1, 240) * 60;
  const bonus = whole("Added seconds", input.bonus, 0, 180);
  const turns = whole("Moves per player", input.moves, 1, 300);
  const pause = whole("Break minutes", input.pause, 0, 120) * 60;
  const buffer = whole("Buffer minutes", input.buffer, 0, 60) * 60;
  if (!["increment", "delay", "fixed"].includes(input.mode))
    throw new Error("Choose a clock mode");
  if (input.mode === "fixed" && bonus !== 0)
    throw new Error("Set added seconds to zero for a fixed clock");
  const extra = 2 * turns * bonus;
  const base = 2 * perSide;
  const clock = base + extra;
  const block = clock + buffer;
  const finish = start + rounds * block + (rounds - 1) * pause;
  const times = Array.from({ length: rounds }, (_, i) => {
    const from = start + i * (block + pause);
    return { start: from, playEnd: from + clock, end: from + block };
  });
  let close: number | null = null;
  if ((input.closing ?? "").trim()) {
    close = parseClock(input.closing);
    if (close <= start) close += 86400;
  }
  const slack = close === null ? null : close - finish;
  const warning =
    slack === null
      ? "No room deadline set"
      : slack === 0
        ? "Exact fit. No time in reserve"
        : slack > 0
          ? span(slack) + " left before closing"
          : span(-slack) + " past closing";
  // Count complete blocks. The last block needs a reset but no following break.
  const windowSeconds = close === null ? null : close - start;
  const capacity =
    windowSeconds === null
      ? null
      : Math.min(24, Math.floor((windowSeconds + pause) / (block + pause)));
  const breakLimit =
    windowSeconds === null || rounds === 1 || windowSeconds < rounds * block
      ? null
      : Math.min(
          120,
          Math.floor((windowSeconds - rounds * block) / ((rounds - 1) * 60)),
        );
  const guidance = [];
  if (capacity !== null && windowSeconds !== null) {
    guidance.push(
      capacity === 24
        ? "All 24 supported rounds fit at this pace."
        : capacity === 0
          ? "Even one round with its reset would miss closing."
          : "At this pace, the room fits " +
            capacity +
            (capacity === 1 ? " complete round." : " complete rounds."),
    );
    if (slack !== null && slack < 0 && rounds > 1) {
      if (breakLimit === null) {
        guidance.push(
          "Removing every break would still leave " +
            span(rounds * block - windowSeconds) +
            " to cut from play or resets.",
        );
      } else {
        const revised = start + rounds * block + (rounds - 1) * breakLimit * 60;
        const change =
          breakLimit === 0
            ? "Skip the breaks"
            : "Set each break to " +
              breakLimit +
              (breakLimit === 1 ? " minute" : " minutes");
        guidance.push(
          change +
            " to finish all " +
            rounds +
            " rounds by " +
            at(revised) +
            ". This alternative keeps both clocks and all resets unchanged.",
        );
      }
    }
  }
  const fit = guidance.join(" ");
  const method =
    input.mode === "delay"
      ? "Simple delay"
      : input.mode === "fixed"
        ? "Fixed clock"
        : "Increment";
  const note =
    input.mode === "delay"
      ? "Delay applies only during each turn. Unused seconds expire."
      : input.mode === "increment"
        ? "Assumes one credit per planned turn. Longer games can exceed this budget."
        : "Fixed base per player. There is no added turn time.";
  const text = [
    "Club rounds | " +
      method +
      " | " +
      perSide / 60 +
      " min each" +
      (input.mode === "fixed"
        ? ""
        : ", " + bonus + " s × " + turns + " turns each"),
    "Round | Start | Clock budget ends | Buffer ends",
    ...times.map((r, i) =>
      [i + 1, at(r.start), at(r.playEnd), at(r.end)].join(" | "),
    ),
    "Break between rounds · " +
      span(pause) +
      " | Buffer each round · " +
      span(buffer),
    "Elapsed · " +
      span(finish - start) +
      (close === null ? "" : " | Closing · " + at(close)),
    warning,
    ...(fit ? [fit] : []),
    note,
    "Planning estimate in local time. No clock changes included.",
  ].join("\n");
  return {
    start,
    finish,
    base,
    extra,
    clock,
    block,
    times,
    close,
    slack,
    capacity,
    breakLimit,
    fit,
    warning,
    method,
    note,
    text,
  };
}
