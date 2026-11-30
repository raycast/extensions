import { MAX_LENGTH, MIN_LENGTH, type PasswordDraft, type RandomConfig, type RandomPolicy } from "./types";

const MINIMUM_KEYS = {
  uppercase: "minimumUppercase",
  lowercase: "minimumLowercase",
  numbers: "minimumDigits",
  symbols: "minimumSymbols",
} as const;

export function defaultPolicyFor(flags: {
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
}): RandomPolicy {
  return {
    minimumLength: MIN_LENGTH,
    maximumLength: MAX_LENGTH,
    minimumUppercase: flags.uppercase ? 1 : 0,
    minimumLowercase: flags.lowercase ? 1 : 0,
    minimumDigits: flags.numbers ? 1 : 0,
    minimumSymbols: flags.symbols ? 1 : 0,
  };
}

export function usesLegacySampler(config: RandomConfig): boolean {
  const expected = defaultPolicyFor(config);
  return (
    config.policy.minimumUppercase === expected.minimumUppercase &&
    config.policy.minimumLowercase === expected.minimumLowercase &&
    config.policy.minimumDigits === expected.minimumDigits &&
    config.policy.minimumSymbols === expected.minimumSymbols
  );
}

export function toggleRandomCategory(draft: PasswordDraft, key: keyof typeof MINIMUM_KEYS): PasswordDraft {
  const enabled = !draft.random[key];
  const minimumKey = MINIMUM_KEYS[key];
  const minimum = enabled ? (draft.random[minimumKey] === "0" ? "1" : draft.random[minimumKey]) : "0";
  return {
    ...draft,
    random: {
      ...draft.random,
      [key]: enabled,
      [minimumKey]: minimum,
    },
  };
}
