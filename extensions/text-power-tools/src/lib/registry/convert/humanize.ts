import { parseIntParam } from "../../params";
import { ByteUnit, FixedByteUnit, HumanizeMode, humanizeText } from "../../transforms/humanize";
import { CommandDefinition } from "../../types";

const BYTE_UNITS: readonly ByteUnit[] = [
  "bits",
  "bytes",
  "KB",
  "MB",
  "GB",
  "TB",
  "PB",
  "EB",
  "KiB",
  "MiB",
  "GiB",
  "TiB",
  "PiB",
  "EiB",
];

const BYTE_UNIT_OPTIONS = BYTE_UNITS.map((u) => ({ title: u, value: u }));

function parseFromByteUnit(raw: string | undefined): "auto" | ByteUnit {
  if (raw && (BYTE_UNITS as readonly string[]).includes(raw)) {
    return raw as ByteUnit;
  }
  return "auto";
}

function parseToByteUnit(raw: string | undefined): ByteUnit {
  if (raw && (BYTE_UNITS as readonly string[]).includes(raw)) {
    return raw as ByteUnit;
  }
  return "MiB";
}

const FIXED_BYTE_UNITS: readonly FixedByteUnit[] = ["auto", "B", "KiB", "MiB", "GiB", "KB", "MB", "GB"];

function parseFixedByteUnit(raw: string | undefined): FixedByteUnit {
  if (raw && (FIXED_BYTE_UNITS as readonly string[]).includes(raw)) {
    return raw as FixedByteUnit;
  }
  return "auto";
}

const HUMANIZE_MODES: readonly HumanizeMode[] = [
  "auto",
  "bytesBinary",
  "bytesDecimal",
  "bytesCompare",
  "convertBytes",
  "duration",
  "durationShort",
  "numberShort",
  "numberLong",
  "ordinal",
  "numberWords",
  "list",
  "cron",
  "cronNextRuns",
];

function parseHumanizeMode(raw: string | undefined): HumanizeMode {
  if (raw && (HUMANIZE_MODES as readonly string[]).includes(raw)) {
    return raw as HumanizeMode;
  }
  return "auto";
}

export const humanizeCommand: CommandDefinition = {
  id: "textPowerTools.humanize",
  cliName: "cmd-humanize",
  title: "Humanize (Bytes, Time, Numbers)",
  category: "Convert",
  kind: "transform",
  customView: "optionList",
  keywords: [
    "humanize",
    "bytes",
    "size",
    "mib",
    "duration",
    "time",
    "ms",
    "ordinal",
    "words",
    "number",
    "readable",
    "cron",
  ],
  parameters: [
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "auto",
      options: [
        { title: "Auto-detect", value: "auto" },
        { title: "Byte Size (Binary: KiB / MiB / GiB)", value: "bytesBinary" },
        { title: "Byte Size (Decimal: KB / MB / GB)", value: "bytesDecimal" },
        { title: "Byte Size (Compare Binary & Decimal)", value: "bytesCompare" },
        { title: "Convert Byte / Bit Units", value: "convertBytes" },
        { title: "Duration (Long: 2 days 4 hours)", value: "duration" },
        { title: "Duration (Compact: 2d 4h 25m)", value: "durationShort" },
        { title: "Compact Number (1.23M)", value: "numberShort" },
        { title: "Long Number (1.23 million)", value: "numberLong" },
        { title: "Ordinal (1st, 2nd, 3rd)", value: "ordinal" },
        { title: "Number to Words", value: "numberWords" },
        { title: "Humanize List (a, b, and c)", value: "list" },
        { title: "Cron Expression (*/15 9-17 * * 1-5)", value: "cron" },
        { title: "Cron Next Runs (Preview)", value: "cronNextRuns" },
      ],
    },
    { name: "decimals", label: "Decimal Places", type: "number", defaultValue: "2", required: false },
    {
      name: "fixedByteUnit",
      label: "Fixed Byte Unit",
      type: "select",
      defaultValue: "auto",
      inline: false,
      options: [
        { title: "Auto", value: "auto" },
        { title: "B (Bytes)", value: "B" },
        { title: "KiB (1024)", value: "KiB" },
        { title: "MiB (1024²)", value: "MiB" },
        { title: "GiB (1024³)", value: "GiB" },
        { title: "KB (1000)", value: "KB" },
        { title: "MB (1000²)", value: "MB" },
        { title: "GB (1000³)", value: "GB" },
      ],
    },
    {
      name: "fromByteUnit",
      label: "From Byte Unit (Convert)",
      type: "select",
      defaultValue: "auto",
      inline: false,
      options: [{ title: "Auto-detect (default: bytes)", value: "auto" }, ...BYTE_UNIT_OPTIONS],
    },
    {
      name: "toByteUnit",
      label: "To Byte Unit (Convert)",
      type: "select",
      defaultValue: "MiB",
      inline: false,
      options: BYTE_UNIT_OPTIONS,
    },
    {
      name: "referenceDate",
      label: "Reference Date (Cron Next Runs)",
      type: "text",
      placeholder: "ISO date (default: now)",
      required: false,
      inline: false,
    },
    {
      name: "timezone",
      label: "Timezone (Cron Next Runs)",
      type: "text",
      placeholder: "UTC (e.g. Asia/Tehran, America/New_York)",
      required: false,
      inline: false,
    },
    {
      name: "runCount",
      label: "Run Count (Cron Next Runs)",
      type: "number",
      defaultValue: "5",
      placeholder: "5",
      required: false,
      inline: false,
    },
  ],
  execute: (ctx) =>
    humanizeText(
      ctx.input,
      parseHumanizeMode(ctx.params.mode),
      parseIntParam(ctx.params.decimals, 2, "Decimal Places"),
      parseFixedByteUnit(ctx.params.fixedByteUnit),
      {
        fromByteUnit: parseFromByteUnit(ctx.params.fromByteUnit),
        toByteUnit: parseToByteUnit(ctx.params.toByteUnit),
        referenceDate: ctx.params.referenceDate,
        timezone: ctx.params.timezone,
        runCount: parseIntParam(ctx.params.runCount, 5, "Run Count"),
      },
    ),
};
