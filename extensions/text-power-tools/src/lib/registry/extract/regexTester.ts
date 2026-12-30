import { applyRegexReplacement, evaluateRegex } from "../../transforms/regexTest";
import { CommandDefinition } from "../../types";

export const regexTesterCommand: CommandDefinition = {
  id: "textPowerTools.regexTester",
  cliName: "cmd-regex-tester",
  lineBased: false,
  title: "Interactive Regex Tester",
  category: "Extract",
  kind: "transform",
  customView: "regexTester",
  keywords: ["regex", "regexp", "test", "tester", "match", "groups", "capture", "playground", "pattern", "debug"],
  parameters: [
    { name: "pattern", label: "Pattern", type: "text", required: true, inline: false },
    { name: "flags", label: "Flags", type: "text", defaultValue: "gm", inline: false },
    {
      name: "operation",
      label: "Operation",
      type: "select",
      defaultValue: "matches",
      inline: false,
      options: [
        { title: "Extract Matches", value: "matches" },
        { title: "Replace", value: "replace" },
      ],
    },
    { name: "replacement", label: "Replacement", type: "text", inline: false },
  ],
  execute: (ctx) => {
    const pattern = ctx.params.pattern ?? "";
    const flags = ctx.params.flags ?? "gm";
    if (!pattern) {
      return { output: "", message: "Open Interactive Regex Tester to type a pattern live" };
    }
    if (ctx.params.operation === "replace") {
      const { output } = applyRegexReplacement(ctx.input, pattern, flags, ctx.params.replacement ?? "");
      return { output };
    }
    const res = evaluateRegex(ctx.input, pattern, flags);
    if (res.error) {
      throw new Error(`Invalid regex: ${res.error}`);
    }
    return {
      output: res.matches.map((m) => m.match).join("\n"),
      message: `${res.matches.length} match${res.matches.length === 1 ? "" : "es"}`,
    };
  },
};
