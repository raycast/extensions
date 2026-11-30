export const MIN_LENGTH = 4;
export const MAX_LENGTH = 128;
export const DEFAULT_LENGTH = 20;
export const DEFAULT_SYMBOLS = "!@#$%^&*-_=+?";
export const AMBIGUOUS_CHARACTERS = "0Oo1lI|";
export const MAX_GENERATION_ATTEMPTS = 10_000;
export const CONFIG_VERSION = 3;
export const CONFIG_STORAGE_KEY = "password-generator:config";
export const LEGACY_CONFIG_STORAGE_KEY = "password-generator:config:v1";
export const MIN_WORD_COUNT = 3;
export const MAX_WORD_COUNT = 8;
export const DEFAULT_WORD_COUNT = 6;
export const MIN_PIN_LENGTH = 4;
export const MAX_PIN_LENGTH = 12;
export const DEFAULT_PIN_LENGTH = 6;
export const RANDOM_LENGTH_PRESETS = [8, 12, 16, 20, 24, 32, 48, 64, 128] as const;

export type PasswordType = "random" | "memorable" | "pin";
export type MemorableSeparator = string;
export type StrengthLabel = "Weak" | "Fair" | "Strong" | "Excellent";

export type RandomPolicy = {
  minimumLength: number;
  maximumLength: number;
  minimumUppercase: number;
  minimumLowercase: number;
  minimumDigits: number;
  minimumSymbols: number;
};

export type RandomConfig = {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
  customSymbols: string;
  excludeAmbiguous: boolean;
  excludedCharacters: string;
  policy: RandomPolicy;
};

export type MemorableConfig = {
  wordCount: number;
  capitalize: boolean;
  useFullWords: boolean;
  separator: MemorableSeparator;
};

export type PinConfig = {
  length: number;
};

export type PasswordConfig = {
  type: PasswordType;
  random: RandomConfig;
  memorable: MemorableConfig;
  pin: PinConfig;
};

export type PasswordResult = {
  password: string;
  type: PasswordType;
  entropyBits: number;
  strength: StrengthLabel;
  length: number;
};

export type PasswordDraft = {
  type: PasswordType;
  random: {
    length: string;
    uppercase: boolean;
    lowercase: boolean;
    numbers: boolean;
    symbols: boolean;
    customSymbols: string;
    excludeAmbiguous: boolean;
    excludedCharacters: string;
    minimumLength: string;
    maximumLength: string;
    minimumUppercase: string;
    minimumLowercase: string;
    minimumDigits: string;
    minimumSymbols: string;
  };
  memorable: {
    wordCount: string;
    capitalize: boolean;
    useFullWords: boolean;
    separator: MemorableSeparator;
  };
  pin: {
    length: string;
  };
};

export type ConfigField =
  | "length"
  | "categories"
  | "customSymbols"
  | "excludedCharacters"
  | "excludeAmbiguous"
  | "uppercase"
  | "lowercase"
  | "numbers"
  | "symbols"
  | "wordCount"
  | "separator"
  | "pinLength"
  | "type"
  | "minimumLength"
  | "maximumLength"
  | "minimumUppercase"
  | "minimumLowercase"
  | "minimumDigits"
  | "minimumSymbols"
  | "profileName";

export type FieldError = {
  field: ConfigField;
  message: string;
};

export type ValidationResult = { ok: true; config: PasswordConfig } | { ok: false; errors: readonly FieldError[] };

export type LoadResult =
  | { status: "missing" }
  | { status: "valid"; config: PasswordConfig }
  | { status: "legacy"; config: PasswordConfig }
  | { status: "corrupt" }
  | { status: "unsupported-version" };

export type FailureKind = "generate" | "save" | "copy" | "paste" | "load";
export type QuickCommandMode = "random" | "memorable" | "pin";
