import { generationFacts } from "./password-result";
import { applyProfile, type PasswordProfile } from "./profiles";
import { createDefaultConfig } from "./defaults";
import { assertNever } from "./modes";

const DESCRIPTIONS: Record<string, string> = {
  "builtin:strong-random": "Everyday strong password. Same rules as the default random generator.",
  "builtin:long-random": "32 random characters with ambiguous characters removed.",
  "builtin:alphanumeric": "Letters and digits only.",
  "builtin:memorable": "Six capitalized words separated by periods.",
  "builtin:short-memorable": "Four capitalized words separated by periods.",
  "builtin:pin": "Six-digit PIN. Short PINs are easy to guess.",
  "builtin:high-security": "32 characters from every class, at least two of each, with ambiguous characters removed.",
  "builtin:long-passphrase":
    "Eight capitalized full words separated by spaced hyphens. A bare hyphen is not used because it appears inside a word in the bundled list.",
  "builtin:wifi-passphrase":
    "24-character WPA2/WPA3 Personal passphrase made of letters and digits. This is not a 64-character hexadecimal PSK, and it is not guaranteed to work on every router.",
  "builtin:legacy-compatibility":
    "Eight letters and digits for older systems. This is weaker than the other random profiles and is not recommended for general use.",
  "builtin:device-pin": "Four-digit PIN for devices that require one. Short PINs are easy to guess.",
};

export function profileSummary(profile: PasswordProfile): string {
  switch (profile.type) {
    case "random": {
      if (!profile.random) {
        return "Unsupported profile.";
      }
      const random = profile.random;
      const classes = [
        random.uppercase ? "uppercase" : "",
        random.lowercase ? "lowercase" : "",
        random.numbers ? "digits" : "",
        random.symbols ? "symbols" : "",
      ].filter((entry) => entry.length > 0);
      const ambiguous = random.excludeAmbiguous ? "Ambiguous characters excluded." : "Ambiguous characters allowed.";
      return `${random.length} characters. ${classes.join(", ")}. ${ambiguous}`;
    }
    case "memorable": {
      if (!profile.memorable) {
        return "Unsupported profile.";
      }
      const memorable = profile.memorable;
      const separator =
        memorable.separator === "digit"
          ? "a random digit"
          : memorable.separator === ""
            ? "no separator"
            : memorable.separator;
      const words = memorable.useFullWords ? "full words" : "shortened words";
      const capital =
        memorable.capitalization === "upper"
          ? "uppercase"
          : memorable.capitalization === "first"
            ? "capitalized"
            : "lowercase";
      return `${memorable.wordCount} ${words}, ${capital}, separator ${separator}.`;
    }
    case "pin":
      return profile.pin
        ? `${profile.pin.length} digits${profile.pin.noRepeat ? ", no repeated digits" : ""}.`
        : "Unsupported profile.";
    case "pattern":
      return profile.pattern ? `Template ${profile.pattern.template}.` : "Unsupported profile.";
    default:
      return assertNever(profile.type);
  }
}

export function profileDescription(profile: PasswordProfile): string {
  return DESCRIPTIONS[profile.id] ?? profileSummary(profile);
}

export function profileSearchText(profile: PasswordProfile): string[] {
  return [profile.name, profile.type, profileDescription(profile), profileSummary(profile)];
}

export function profileEntropyText(profile: PasswordProfile): string | null {
  try {
    const facts = generationFacts(applyProfile(createDefaultConfig(), profile));
    if (!facts) {
      return null;
    }
    return `${facts.entropyBits.toFixed(1)} bits`;
  } catch {
    return null;
  }
}
