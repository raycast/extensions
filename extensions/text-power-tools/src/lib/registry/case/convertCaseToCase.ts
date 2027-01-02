import { SELECTIVE_CASE_OPTIONS, SelectiveCaseType, convertCaseToCase } from "../../transforms/case/selectiveCase";
import { CommandDefinition } from "../../types";

const SELECTIVE_CASE_PARAM_OPTIONS = SELECTIVE_CASE_OPTIONS.map(({ title, value }) => ({ title, value }));

const SELECTIVE_CASES = new Set<SelectiveCaseType>(SELECTIVE_CASE_OPTIONS.map((opt) => opt.value));

function parseSelectiveCase(raw: string | undefined, fallback: SelectiveCaseType): SelectiveCaseType {
  if (raw && SELECTIVE_CASES.has(raw as SelectiveCaseType)) {
    return raw as SelectiveCaseType;
  }
  return fallback;
}

export const convertCaseToCaseCommand: CommandDefinition = {
  id: "textPowerTools.convertCaseToCase",
  cliName: "cmd-convert-case-to-case",
  title: "Convert Case to Case",
  category: "ChangeCase",
  kind: "transform",
  customView: "convertCase",
  keywords: [
    "case",
    "convert",
    "identifier",
    "selective",
    "camel",
    "pascal",
    "snake",
    "kebab",
    "constant",
    "dot",
    "pascal_snake",
    "code",
  ],
  parameters: [
    {
      name: "fromCase",
      label: "From Case",
      type: "select",
      defaultValue: "snakeCase",
      inline: false,
      options: SELECTIVE_CASE_PARAM_OPTIONS,
    },
    {
      name: "toCase",
      label: "To Case",
      type: "select",
      defaultValue: "camelCase",
      inline: false,
      options: SELECTIVE_CASE_PARAM_OPTIONS,
    },
    {
      name: "occurrences",
      type: "text",
      label: "Occurrence Numbers",
      placeholder: "All or e.g. 1,3",
      inline: false,
      persist: false,
    },
  ],
  execute: (ctx) => ({
    output: convertCaseToCase(
      ctx.input,
      parseSelectiveCase(ctx.params.fromCase, "snakeCase"),
      parseSelectiveCase(ctx.params.toCase, "camelCase"),
      ctx.params.occurrences,
    ),
  }),
};
