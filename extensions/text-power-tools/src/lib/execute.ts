import { CommandCategoryId, CommandContext, CommandDefinition, ExecutionResult } from "./types";

function isLineBasedCategory(category: CommandCategoryId): boolean {
  switch (category) {
    case "Count":
    case "Sort":
    case "ChangeCase":
    case "Sanitize":
    case "Extract":
    case "Filter":
    case "Convert":
    case "Format":
    case "JoinSplit":
      return true;
    default:
      return false;
  }
}

export function isLineBased(definition: CommandDefinition): boolean {
  return definition.lineBased ?? isLineBasedCategory(definition.category);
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
    requiresManualConfirmation: result.requiresManualConfirmation,
    confirmationReason: result.confirmationReason,
    duplicateKeys: result.duplicateKeys,
    approximateDiff: result.approximateDiff,
  };
}
