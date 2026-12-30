export type Totals = {
  commands: number;
  input: number;
  output: number;
  saved: number;
};
export type Day = Totals & { date: string };
export type Report = { total: Totals; days: Day[] };
export type Entry = {
  id: string;
  timestamp: string;
  command: string;
  input: number;
  output: number;
  saved: number;
};

export const periods = {
  "1": "Today",
  "7": "Last 7 Days",
  "30": "Last 30 Days",
  all: "All Time",
} as const;
export type Period = keyof typeof periods;

const invalid = "Unexpected RTK report. Update the RTK CLI and try again.";

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(invalid);
  return value as Record<string, unknown>;
}

function count(value: unknown, signed = false) {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    (!signed && value < 0)
  )
    throw new Error(invalid);
  return value;
}

function tokens(row: Record<string, unknown>) {
  return {
    input: count(row.input_tokens),
    output: count(row.output_tokens),
    saved: count(row.saved_tokens, true),
  };
}

export function parseReport(data: unknown): Report {
  const { summary, daily } = object(data);
  const fields = object(summary);
  const total = {
    commands: count(fields.total_commands),
    input: count(fields.total_input),
    output: count(fields.total_output),
    saved: count(fields.total_saved),
  };
  if (
    total.saved > total.input ||
    !Array.isArray(daily) ||
    (!daily.length && total.commands)
  )
    throw new Error(invalid);
  const days = daily.map((value) => {
    const row = object(value);
    const date = row.date;
    if (
      typeof date !== "string" ||
      !/^\d{4}-\d\d-\d\d$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date
    ) {
      throw new Error(invalid);
    }
    const metrics = tokens(row);
    if (metrics.saved < 0 || metrics.saved > metrics.input)
      throw new Error(invalid);
    return { date, commands: count(row.commands), ...metrics };
  });
  return { total, days: days.sort((a, b) => b.date.localeCompare(a.date)) };
}

export function selectPeriod(
  report: Report,
  period: Period,
  now = new Date(),
): Report {
  if (period === "all") return report;
  // SQLite DATE(timestamp) in RTK groups commands by UTC day.
  const day = (offset: number) =>
    new Date(now.getTime() - offset * 86400000).toISOString().slice(0, 10);
  const from = day(Number(period) - 1);
  const through = day(0);
  const days = report.days.filter(
    ({ date }) => date >= from && date <= through,
  );
  const total: Totals = { commands: 0, input: 0, output: 0, saved: 0 };
  for (const row of days) {
    total.commands += row.commands;
    total.input += row.input;
    total.output += row.output;
    total.saved += row.saved;
  }
  return { days, total };
}

// Keep arguments, file names and prompt text out of both the UI and search index.
function commandName(command: string) {
  const [, tool, sub] =
    /^rtk\s+([a-z][a-z0-9_-]*)(?:\s+([a-z][a-z-]+))?(?:\s|$)/i.exec(
      command.trim(),
    ) ?? [];
  if (!tool) return "RTK";
  if (
    tool === "git" &&
    sub &&
    /^(status|add|diff|log|show|commit|fetch|push|pull|branch|blame|stash)$/.test(
      sub,
    )
  ) {
    return "rtk git " + sub;
  }
  return "rtk " + tool;
}

export function parseHistory(data: unknown): Entry[] {
  const { commands } = object(data);
  if (!Array.isArray(commands))
    throw new Error(
      "Command history requires an RTK version with JSON history support.",
    );
  return commands
    .map((value) => {
      const row = object(value);
      const { timestamp, rtk_cmd } = row;
      if (
        typeof timestamp !== "string" ||
        !Number.isFinite(Date.parse(timestamp)) ||
        typeof rtk_cmd !== "string"
      ) {
        throw new Error(invalid);
      }
      return {
        id: String(count(row.id)),
        timestamp,
        command: commandName(rtk_cmd),
        ...tokens(row),
      };
    })
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
}

// RTK floors negative savings at zero per command (summary) or day (daily).
// Compare the actual totals to include commands that made the output larger.
export function outputChange({
  input,
  output,
}: Pick<Totals, "input" | "output">) {
  const increased = output > input;
  const rate = input === 0 ? undefined : Math.abs(input - output) / input;
  return {
    increased,
    value: rate === undefined ? "—" : Math.round(rate * 1000) / 10 + "%",
    fraction: increased ? undefined : rate,
  };
}

export const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumSignificantDigits: 3,
});
export const exact = new Intl.NumberFormat("en-US");

export function tokenCount(value: number) {
  return exact.format(value) + (Math.abs(value) === 1 ? " token" : " tokens");
}
