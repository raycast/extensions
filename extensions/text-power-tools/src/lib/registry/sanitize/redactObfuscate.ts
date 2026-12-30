import { RedactObfuscateMode, redactObfuscate } from "../../transforms/sanitize/redact";
import { CommandDefinition } from "../../types";

export const redactObfuscateCommand: CommandDefinition = {
  id: "textPowerTools.redactObfuscate",
  cliName: "cmd-redact-obfuscate",
  title: "Redact / Obfuscate",
  category: "Sanitize",
  kind: "transform",
  keywords: ["redact", "obfuscate", "mask", "anonymize", "privacy", "email", "ip", "url", "secret"],
  parameters: [
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "redactAll",
      options: [
        { title: "Redact all (IP, email, URL)", value: "redactAll" },
        { title: "Redact named fields (JSON/YAML/KV)", value: "redactFields" },
        { title: "Redact emails", value: "redactEmail" },
        { title: "Redact IP addresses (IPv4 & IPv6)", value: "redactIp" },
        { title: "Redact URLs", value: "redactUrl" },
        { title: "Obfuscate words", value: "obfuscateWords" },
        { title: "Obfuscate characters", value: "obfuscateChars" },
      ],
    },
    {
      name: "replacement",
      label: "Replacement (for redact modes)",
      type: "text",
      defaultValue: "[REDACTED]",
      placeholder: "[REDACTED]",
      required: false,
    },
    {
      name: "consistent",
      label: "Consistent Pseudonym Labels",
      type: "select",
      defaultValue: "no",
      inline: false,
      options: [
        { title: "No (use replacement text)", value: "no" },
        { title: "Yes (stable labels per run)", value: "yes" },
      ],
    },
    {
      name: "redactFieldNames",
      label: "Field Names to Redact (JSON/YAML/KV)",
      type: "text",
      defaultValue: "",
      placeholder: "email, phone, token, password",
      required: false,
      inline: false,
    },
  ],
  execute: (ctx) => ({
    output: redactObfuscate(
      ctx.input,
      (ctx.params.mode as RedactObfuscateMode) || "redactAll",
      ctx.params.replacement ?? "[REDACTED]",
      ctx.params.consistent === "yes",
      ctx.params.redactFieldNames ?? "",
    ),
  }),
};
