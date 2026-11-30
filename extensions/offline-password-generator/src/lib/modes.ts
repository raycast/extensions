import { type GeneratorMode, type PasswordType, type QuickCommandMode } from "./types";

const PASSWORD_TYPES = ["random", "memorable", "pin", "pattern"] as const;
const GENERATOR_MODES = ["random", "memorable", "pin", "pattern", "recovery"] as const;
const QUICK_COMMAND_MODES = ["random", "memorable", "pin"] as const;

export function isPasswordType(value: unknown): value is PasswordType {
  return typeof value === "string" && (PASSWORD_TYPES as readonly string[]).includes(value);
}

export function isGeneratorMode(value: unknown): value is GeneratorMode {
  return typeof value === "string" && (GENERATOR_MODES as readonly string[]).includes(value);
}

export function isQuickCommandMode(value: unknown): value is QuickCommandMode {
  return typeof value === "string" && (QUICK_COMMAND_MODES as readonly string[]).includes(value);
}

export function assertNever(value: never): never {
  void value;
  throw new Error("Could not generate a password.");
}
