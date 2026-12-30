import { parseIntParam } from "../../params";
import { slugifyLines } from "../../transforms/case/textOps";
import { CommandDefinition } from "../../types";

export function resolveSlugifyAlphabet(alphabetParam: string | undefined): "ascii" | "unicode" {
  return alphabetParam === "unicode" ? "unicode" : "ascii";
}

export function shouldOfferUnicodeSlugFallback(
  alphabetParam: string | undefined,
  latinOutput: string,
  input: string,
): boolean {
  return resolveSlugifyAlphabet(alphabetParam) === "ascii" && input.trim() !== "" && latinOutput.trim() === "";
}

export const slugifyCommand: CommandDefinition = {
  id: "textPowerTools.slugify",
  cliName: "cmd-slugify",
  title: "Slugify",
  category: "ChangeCase",
  kind: "transform",
  instant: true,
  parameters: [
    {
      name: "alphabet",
      label: "Alphabet",
      type: "select",
      defaultValue: "ascii",
      inline: false,
      options: [
        { title: "Latin ASCII", value: "ascii" },
        { title: "Unicode", value: "unicode" },
      ],
    },
    { name: "separator", label: "Separator", type: "text", defaultValue: "-", inline: false },
    {
      name: "maxLength",
      label: "Max Length (0 = unlimited)",
      type: "number",
      defaultValue: "0",
      placeholder: "0",
      required: false,
      inline: false,
    },
  ],
  keywords: ["slug", "url", "kebab"],
  execute: (ctx) => {
    const maxLength = parseIntParam(ctx.params.maxLength, 0, "Max length");
    if (maxLength < 0) {
      throw new Error("Max length must be a non-negative integer.");
    }
    return {
      output: slugifyLines(
        ctx.input,
        resolveSlugifyAlphabet(ctx.params.alphabet) === "unicode",
        ctx.params.separator || "-",
        maxLength,
      ),
    };
  },
};
