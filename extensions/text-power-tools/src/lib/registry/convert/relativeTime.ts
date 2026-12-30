import {
  AbsoluteOutputFormat,
  RelativeOutputStyle,
  RelativeTimeDirection,
  convertRelativeTime,
} from "../../transforms/relativeTime";
import { CommandDefinition } from "../../types";

function parseRelativeTimeDirection(raw: string | undefined): RelativeTimeDirection {
  if (raw === "toAbsolute" || raw === "toRelative") {
    return raw;
  }
  return "auto";
}

function parseAbsoluteOutputFormat(raw: string | undefined): AbsoluteOutputFormat {
  if (raw === "time" || raw === "date" || raw === "datetime" || raw === "iso" || raw === "unixSeconds") {
    return raw;
  }
  return "smart";
}

function parseRelativeOutputStyle(raw: string | undefined): RelativeOutputStyle {
  if (raw === "natural" || raw === "detailed") {
    return raw;
  }
  return "descriptive";
}

export const relativeTimeCommand: CommandDefinition = {
  id: "textPowerTools.relativeTime",
  cliName: "cmd-relative-time",
  title: "Relative ↔ Absolute Time",
  category: "Convert",
  kind: "transform",
  customView: "optionList",
  keywords: ["relative", "absolute", "time", "date", "ago", "later", "countdown", "from", "now", "when", "convert"],
  parameters: [
    {
      name: "direction",
      label: "Direction",
      type: "select",
      defaultValue: "auto",
      options: [
        { title: "Auto-detect", value: "auto" },
        { title: "Relative → Absolute", value: "toAbsolute" },
        { title: "Absolute → Relative", value: "toRelative" },
      ],
    },
    {
      name: "format",
      label: "Absolute Format",
      type: "select",
      defaultValue: "smart",
      options: [
        { title: "Smart (Time if today)", value: "smart" },
        { title: "Time (10:54 PM)", value: "time" },
        { title: "Date (Mar 31, 2027)", value: "date" },
        { title: "Date & Time (YYYY-MM-DD HH:mm:ss)", value: "datetime" },
        { title: "ISO 8601", value: "iso" },
        { title: "Unix Timestamp (s)", value: "unixSeconds" },
      ],
    },
    {
      name: "style",
      label: "Relative Style",
      type: "select",
      defaultValue: "descriptive",
      options: [
        { title: "Descriptive (94 days later / 1 hour ago)", value: "descriptive" },
        { title: "Natural (in 94 days / yesterday)", value: "natural" },
        { title: "Detailed (2 hours 15 minutes ago)", value: "detailed" },
      ],
    },
    {
      name: "referenceDate",
      label: "Reference Date (optional ISO date/timestamp)",
      type: "text",
      placeholder: "e.g. 2025-01-10",
      required: false,
      inline: false,
    },
  ],
  execute: (ctx) =>
    convertRelativeTime(ctx.input, {
      direction: parseRelativeTimeDirection(ctx.params.direction),
      format: parseAbsoluteOutputFormat(ctx.params.format),
      style: parseRelativeOutputStyle(ctx.params.style),
      referenceDate: ctx.params.referenceDate,
      settings: ctx.settings,
    }),
};
