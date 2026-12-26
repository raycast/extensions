import { CommandCategoryId, CommandContext, CommandDefinition, ExecutionResult } from "./types";

const LINE_BASED_CATEGORIES: ReadonlySet<CommandCategoryId> = new Set<CommandCategoryId>([
  "FilterLines",
  "ExtractInfo",
  "Pad",
  "SeparateWords",
  "Trim",
  "FormatContentAsTable",
  "ChangeLetters",
  "Join",
  "Sort",
  "InsertLineNumbers",
  "Paste",
  "Converter",
  "IncreaseDecrease",
]);

export function isLineBased(definition: CommandDefinition): boolean {
  return definition.lineBased ?? LINE_BASED_CATEGORIES.has(definition.category);
}

/**
 * Runs a transform/generate definition. For line-based transforms the input is normalised to LF without a trailing
 * newline, and the original line ending style and trailing newline are restored on the output.
 */
export function runDefinition(
  definition: CommandDefinition & { kind: "transform" | "generate" },
  ctx: CommandContext,
): ExecutionResult {
  if (definition.kind !== "transform" || !isLineBased(definition)) {
    return definition.execute(ctx);
  }

  const eol = ctx.input.includes("\r\n") ? "\r\n" : "\n";
  let text = ctx.input.replace(/\r\n/g, "\n");
  const hadTrailingNewline = text.endsWith("\n");
  if (hadTrailingNewline) {
    text = text.slice(0, -1);
  }

  const result = definition.execute({ ...ctx, input: text });
  const restore = (value: string, appendTrailing: boolean): string => {
    let out = eol === "\r\n" ? value.replace(/\n/g, eol) : value;
    if (appendTrailing && hadTrailingNewline && out !== "") {
      out += eol;
    }
    return out;
  };

  return {
    ...result,
    output: restore(result.output, true),
    clipboardText: result.clipboardText === undefined ? undefined : restore(result.clipboardText, false),
  };
}
