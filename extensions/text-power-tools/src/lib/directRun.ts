import { needsSigningKey } from "./pipelines";
import { CommandDefinition } from "./types";

export type InlineCommandArguments = Partial<Record<string, string>>;

export interface DirectCommandReadiness {
  params: Record<string, string>;
  hasAllRequired: boolean;
}

export function buildDirectCommandParams(
  definition: CommandDefinition,
  inlineArgs: InlineCommandArguments | undefined,
): DirectCommandReadiness {
  const defs = definition.parameters ?? [];
  const params: Record<string, string> = {};
  let hasAllRequired = true;

  for (const p of defs) {
    const raw = inlineArgs?.[p.name];
    const hasInlineValue = raw !== undefined && raw !== "";
    const value = hasInlineValue ? raw : (p.defaultValue ?? "");
    params[p.name] = value;
    if ((p.required && value === "") || ((p.requireInlineSelection || p.requireExplicitValue) && !hasInlineValue)) {
      hasAllRequired = false;
    }
  }

  return {
    params,
    hasAllRequired: hasAllRequired && !needsSigningKey({ commandId: definition.id, params }),
  };
}
