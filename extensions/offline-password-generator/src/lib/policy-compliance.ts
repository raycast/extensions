import { buildPools } from "./charset";
import { assertNever, isPasswordType } from "./modes";
import { memorableSeparatorError } from "./memorable";
import { patternAlphabets } from "./pattern";
import { parsePatternTemplate } from "./pattern-parser";
import { effectiveDigits } from "./pin";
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
  const separable = config.separator !== "" && config.separator !== "digit" && !memorableSeparatorError(config);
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
    const characters = Array.from(part);
    if (config.capitalization === "upper") {
      return characters.every((character) => character === character.toLocaleUpperCase("en-US"));
    }
    const first = characters[0] ?? "";
    const upper = first.toLocaleUpperCase("en-US");
    const lower = first.toLocaleLowerCase("en-US");
    if (config.capitalization === "first") {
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
  const pin = profile.pin;
  if (!pin) {
    return [requirement("pin", "PIN", "cannot-evaluate", "This profile cannot be checked.")];
  }
  const pool = effectiveDigits(pin.allowedDigits, pin.excludedDigits);
  const characters = charactersOf(password);
  const lengthMatches = characters.length === pin.length;
  const digits = characters.every((character) => pool.includes(character));
  const unique = new Set(characters).size === characters.length;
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
      digits
        ? "Uses only digits from the allowed pool, including any leading zeros."
        : "Includes a digit this profile does not generate.",
    ),
    requirement(
      "pin-repeat",
      "Repeated digits",
      pin.noRepeat ? (unique ? "passed" : "failed") : "not-applicable",
      pin.noRepeat
        ? unique
          ? "Does not repeat a digit."
          : "Repeats a digit."
        : "This profile allows repeated digits.",
    ),
  ];
}

function patternCompliance(profile: PasswordProfile, password: string): PolicyRequirement[] {
  const pattern = profile.pattern;
  if (!pattern) {
    return [requirement("pattern", "Pattern", "cannot-evaluate", "This profile cannot be checked.")];
  }
  const parsed = parsePatternTemplate(pattern.template);
  if (!parsed.ok) {
    return [requirement("pattern", "Pattern", "cannot-evaluate", "This pattern cannot be checked.")];
  }
  const alphabets = patternAlphabets(pattern);
  const characters = [...password];
  const lengthMatches = characters.length === parsed.pattern.codePoints;
  const requirements: PolicyRequirement[] = [
    requirement(
      "pattern-length",
      "Length",
      lengthMatches ? "passed" : "failed",
      lengthMatches ? "Matches the template length." : "Does not match the template length.",
    ),
  ];
  if (!lengthMatches) {
    requirements.push(
      requirement(
        "pattern-slots",
        "Template",
        "cannot-evaluate",
        "The template cannot be compared when the length differs. A match would not show that the password was generated randomly.",
      ),
    );
    return requirements;
  }
  const mismatches = parsed.pattern.slots.some((slot, index) => {
    const character = characters[index] ?? "";
    if (slot.kind === "literal") {
      return character !== slot.value;
    }
    const pool =
      slot.kind === "upper"
        ? alphabets.upper
        : slot.kind === "lower"
          ? alphabets.lower
          : slot.kind === "digit"
            ? alphabets.digit
            : slot.kind === "symbol"
              ? alphabets.symbol
              : alphabets.alnum;
    return !pool.includes(character);
  });
  requirements.push(
    requirement(
      "pattern-slots",
      "Template",
      mismatches ? "failed" : "passed",
      mismatches
        ? "Does not match the template. A match would not show that the password was generated randomly."
        : "Matches the template positions. This does not show that the password was generated randomly.",
    ),
  );
  return requirements;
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
  if (!isPasswordType(profile.type)) {
    return indeterminate("This profile cannot be checked.");
  }
  let requirements: PolicyRequirement[];
  switch (profile.type) {
    case "random":
      requirements = randomCompliance(config.random, password);
      break;
    case "memorable":
      requirements = memorableCompliance(profile, password);
      break;
    case "pin":
      requirements = pinCompliance(profile, password);
      break;
    case "pattern":
      requirements = patternCompliance(profile, password);
      break;
    default:
      return assertNever(profile.type);
  }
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
