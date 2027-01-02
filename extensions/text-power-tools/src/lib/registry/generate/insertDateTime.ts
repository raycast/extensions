import { DateTimeFactKind, insertFact } from "../../transforms/generate/dateTime";
import { CommandDefinition } from "../../types";

export const insertDateTimeCommand: CommandDefinition = {
  id: "textPowerTools.insertDateTime",
  cliName: "cmd-insert-date-time",
  title: "Insert Date / Time",
  category: "Generate",
  kind: "generate",
  customView: "optionList",
  keywords: ["date", "time", "timestamp", "utc", "unix", "iso", "timezone", "format"],
  parameters: [
    {
      name: "kind",
      label: "Format",
      type: "select",
      defaultValue: "utcTimestamp",
      requireInlineSelection: true,
      options: [
        { title: "UTC ISO timestamp", value: "utcTimestamp" },
        { title: "Unix timestamp (seconds)", value: "unixTimestamp" },
        { title: "Date (en-US)", value: "date" },
        { title: "Local date", value: "localDate" },
        { title: "Time (en-US)", value: "time" },
        { title: "Local time", value: "localTime" },
        { title: "Timestamp (en-US)", value: "timestamp" },
        { title: "Local timestamp", value: "localTimestamp" },
      ],
    },
    {
      name: "customFormat",
      label: "Custom Format (optional)",
      type: "text",
      placeholder: "YYYY-MM-DD HH:mm:ss",
      defaultValue: "",
      required: false,
      inline: false,
    },
    {
      name: "timezone",
      label: "Timezone (IANA, optional)",
      type: "text",
      placeholder: "Asia/Tehran or UTC",
      defaultValue: "",
      required: false,
      inline: false,
    },
  ],
  execute: (ctx) => ({
    output: insertFact((ctx.params.kind as DateTimeFactKind) || "utcTimestamp", ctx.settings, {
      customFormat: ctx.params.customFormat,
      timezone: ctx.params.timezone,
    }),
  }),
};
