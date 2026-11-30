import { buildPools } from "./charset";
import { memorableSeparatorError } from "./memorable";
import { applyProfile, type PasswordProfile } from "./profiles";
import { createDefaultConfig } from "./defaults";
import { AMBIGUOUS_CHARACTERS, type PasswordConfig, type RandomConfig } from "./types";
import { validateConfig } from "./validate";

export type RequirementStatus = "passed" | "failed" | "cannot-evaluate" | "not-applicable";
export type ComplianceState = "compliant" | "noncompliant" | "indeterminate";

export type PolicyRequirement = {
  id: string;
  label: string;
  status: RequirementStatus;
  detail: string;
};

export type PolicyCompliance = {
  state: ComplianceState;
  requirements: PolicyRequirement[];
};

export function complianceState(requirements: readonly PolicyRequirement[]): ComplianceState {
  if (requirements.some((item) => item.status === "failed")) {
    return "noncompliant";
  }
  if (requirements.some((item) => item.status === "cannot-evaluate")) {
    return "indeterminate";
  }
  return "compliant";
}

function requirement(id: string, label: string, status: RequirementStatus, detail: string): PolicyRequirement {
  return { id, label, status, detail };
}

function charactersOf(password: string): string[] {
  return Array.from(password);
}

function countMembers(characters: readonly string[], alphabet: string): number {
  const allowed = new Set(alphabet);
  return characters.filter((character) => allowed.has(character)).length;
}

function indeterminate(detail: string): PolicyCompliance {
  return {
    state: "indeterminate",
    requirements: [requirement("policy", "Policy", "cannot-evaluate", detail)],
  };
}

function randomCompliance(config: RandomConfig, password: string): PolicyRequirement[] {
  const characters = charactersOf(password);
  const length = characters.length;
  const pools = buildPools(config);
  const allowed = new Set(pools.alphabet);
  const requirements: PolicyRequirement[] = [
    requirement(
      "configured-length",
      "Generated length",
      length === config.length ? "passed" : "failed",
      length === config.length
        ? "Matches the length this profile generates."
        : "Does not match the length this profile generates.",
    ),
    requirement(
      "minimum-length",
      "Minimum length",
      length >= config.policy.minimumLength ? "passed" : "failed",
      length >= config.policy.minimumLength ? "Meets the minimum length." : "Shorter than the minimum length.",
    ),
    requirement(
      "maximum-length",
      "Maximum length",
      length <= config.policy.maximumLength ? "passed" : "failed",
      length <= config.policy.maximumLength ? "Within the maximum length." : "Longer than the maximum length.",
    ),
  ];
  const classes: Array<{ id: string; label: string; pool: string; minimum: number }> = [
    { id: "uppercase", label: "Uppercase", pool: pools.uppercase, minimum: config.policy.minimumUppercase },
    { id: "lowercase", label: "Lowercase", pool: pools.lowercase, minimum: config.policy.minimumLowercase },
    { id: "digits", label: "Digits", pool: pools.numbers, minimum: config.policy.minimumDigits },
    { id: "symbols", label: "Symbols", pool: pools.symbols, minimum: config.policy.minimumSymbols },
  ];
  for (const item of classes) {
    if (item.minimum === 0) {
      requirements.push(
        requirement(item.id, item.label, "not-applicable", "This profile does not require this class."),
      );
      continue;
    }
    const count = countMembers(characters, item.pool);
    requirements.push(
      requirement(
        item.id,
        item.label,
        count >= item.minimum ? "passed" : "failed",
        count >= item.minimum ? "Meets the required count." : "Does not meet the required count.",
      ),
    );
  }
  const outside = characters.some((character) => !allowed.has(character));
  requirements.push(
    requirement(
      "allowed-pool",
      "Allowed characters",
      outside ? "failed" : "passed",
      outside ? "Includes a character this profile does not generate." : "Uses only characters this profile generates.",
    ),
  );
  const excluded = new Set<string>();
  if (config.excludeAmbiguous) {
    for (const character of AMBIGUOUS_CHARACTERS) {
      excluded.add(character);
    }
  }
  for (const character of config.excludedCharacters) {
    excluded.add(character);
  }
  if (excluded.size === 0) {
    requirements.push(
      requirement("excluded", "Excluded characters", "not-applicable", "This profile does not exclude characters."),
    );
  } else {
    const hit = characters.some((character) => excluded.has(character));
    requirements.push(
      requirement(
        "excluded",
        "Excluded characters",
        hit ? "failed" : "passed",
        hit ? "Includes an excluded character." : "Does not include an excluded character.",
      ),
    );
  }
  return requirements;
}

function memorableCompliance(profile: PasswordProfile, password: string): PolicyRequirement[] {
  const config = profile.memorable;
  if (!config) {
    return [requirement("memorable", "Passphrase", "cannot-evaluate", "This profile cannot be checked.")];
  }
  const requirements: PolicyRequirement[] = [
    requirement(
      "word-membership",
      "Word list",
      "cannot-evaluate",
      "Word membership cannot be verified from the typed text.",
    ),
  ];
  const separable =
    config.separator !== "" &&
    config.separator !== "digit" &&
    !memorableSeparatorError(config.separator, config.useFullWords);
  if (!separable) {
    requirements.push(
      requirement("word-count", "Word count", "cannot-evaluate", "The separator does not show a single word count."),
      requirement(
        "capitalization",
        "Capitalization",
        "cannot-evaluate",
        "Capitalization cannot be checked without a clear word split.",
      ),
    );
    return requirements;
  }
  const parts = password.split(config.separator);
  const countMatches = parts.length === config.wordCount && parts.every((part) => part.length > 0);
  requirements.push(
    requirement(
      "word-count",
      "Word count",
      countMatches ? "passed" : "failed",
      countMatches ? "The word count matches this profile." : "The word count does not match this profile.",
    ),
  );
  if (!countMatches) {
    requirements.push(
      requirement(
        "capitalization",
        "Capitalization",
        "cannot-evaluate",
        "Capitalization cannot be checked for this split.",
      ),
    );
    return requirements;
  }
  const caseMatches = parts.every((part) => {
    const first = Array.from(part)[0] ?? "";
    const upper = first.toLocaleUpperCase("en-US");
    const lower = first.toLocaleLowerCase("en-US");
    if (config.capitalize) {
      return first === upper && first !== lower;
    }
    return first === lower;
  });
  requirements.push(
    requirement(
      "capitalization",
      "Capitalization",
      caseMatches ? "passed" : "failed",
      caseMatches ? "Capitalization matches this profile." : "Capitalization does not match this profile.",
    ),
  );
  return requirements;
}

function pinCompliance(profile: PasswordProfile, password: string): PolicyRequirement[] {
  const length = profile.pin?.length;
  if (!length) {
    return [requirement("pin", "PIN", "cannot-evaluate", "This profile cannot be checked.")];
  }
  const characters = charactersOf(password);
  const lengthMatches = characters.length === length;
  const digits = characters.every((character) => character >= "0" && character <= "9");
  return [
    requirement(
      "pin-length",
      "Length",
      lengthMatches ? "passed" : "failed",
      lengthMatches ? "Matches the PIN length." : "Does not match the PIN length.",
    ),
    requirement(
      "pin-digits",
      "Digits",
      digits ? "passed" : "failed",
      digits ? "Uses only digits, including any leading zeros." : "Includes a character that is not a digit.",
    ),
    requirement("pin-exclusions", "Excluded digits", "not-applicable", "This PIN profile does not exclude digits."),
  ];
}

export function evaluateProfilePolicy(password: string, profile: PasswordProfile): PolicyCompliance {
  let config: PasswordConfig;
  try {
    config = applyProfile(createDefaultConfig(), profile);
  } catch {
    return indeterminate("This profile cannot be checked.");
  }
  if (!validateConfig(config).ok) {
    return indeterminate("This profile cannot be checked.");
  }
  const requirements =
    profile.type === "random"
      ? randomCompliance(config.random, password)
      : profile.type === "memorable"
        ? memorableCompliance(profile, password)
        : pinCompliance(profile, password);
  return { state: complianceState(requirements), requirements };
}

export function policyStateLabel(state: ComplianceState): string {
  if (state === "compliant") {
    return "Compliant";
  }
  if (state === "noncompliant") {
    return "Noncompliant";
  }
  return "Indeterminate";
}
