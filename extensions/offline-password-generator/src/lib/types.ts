export const MIN_LENGTH = 4;
export const MAX_LENGTH = 128;
export const DEFAULT_LENGTH = 20;
export const DEFAULT_SYMBOLS = "!@#$%^&*-_=+?";
export const AMBIGUOUS_CHARACTERS = "0Oo1lI|";
export const MAX_GENERATION_ATTEMPTS = 10_000;
export const CONFIG_VERSION = 4;
export const CONFIG_STORAGE_KEY = "password-generator:config";
export const LEGACY_CONFIG_STORAGE_KEY = "password-generator:config:v1";
export const MIN_WORD_COUNT = 3;
export const MAX_WORD_COUNT = 8;
export const DEFAULT_WORD_COUNT = 6;
export const MIN_WORD_LENGTH = 1;
export const MAX_WORD_LENGTH = 32;
export const DEFAULT_MIN_WORD_LENGTH = 1;
export const DEFAULT_MAX_WORD_LENGTH = 32;
export const DEFAULT_WORD_LIST_ID = "eff-short-2";
export const MIN_PIN_LENGTH = 4;
export const MAX_PIN_LENGTH = 12;
export const DEFAULT_PIN_LENGTH = 6;
export const DEFAULT_PIN_DIGITS = "0123456789";
export const MAX_TEMPLATE_SOURCE = 256;
export const MAX_PATTERN_OUTPUT = 128;
export const DEFAULT_PATTERN_TEMPLATE = "AAAA-9999-aaaa";
export const MIN_RECOVERY_COUNT = 1;
export const MAX_RECOVERY_COUNT = 20;
export const DEFAULT_RECOVERY_COUNT = 10;
export const MIN_RECOVERY_GROUPS = 2;
export const MAX_RECOVERY_GROUPS = 6;
export const DEFAULT_RECOVERY_GROUPS = 3;
export const MIN_RECOVERY_GROUP_LENGTH = 3;
export const MAX_RECOVERY_GROUP_LENGTH = 8;
export const DEFAULT_RECOVERY_GROUP_LENGTH = 4;
export const MAX_RECOVERY_BODY = 32;
export const MAX_RECOVERY_SEPARATOR = 4;
export const RANDOM_LENGTH_PRESETS = [8, 12, 16, 20, 24, 32, 48, 64, 128] as const;

export type PasswordType = "random" | "memorable" | "pin" | "pattern";
export type GeneratorMode = PasswordType | "recovery";
export type QuickCommandMode = "random" | "memorable" | "pin";
export type Capitalization = "lower" | "first" | "upper";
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
  capitalization: Capitalization;
  useFullWords: boolean;
  separator: MemorableSeparator;
  minWordLength: number;
  maxWordLength: number;
  wordListId: string;
};

export type PinConfig = {
  length: number;
  allowedDigits: string;
  excludedDigits: string;
  noRepeat: boolean;
};

export type PatternConfig = {
  template: string;
  customSymbols: string;
  excludeAmbiguous: boolean;
  excludedCharacters: string;
};

export type RecoveryConfig = {
  count: number;
  groups: number;
  groupLength: number;
  uppercase: boolean;
  lowercase: boolean;
  digits: boolean;
  excludeAmbiguous: boolean;
  separator: string;
  unique: boolean;
};

export type PasswordConfig = {
  type: GeneratorMode;
  random: RandomConfig;
  memorable: MemorableConfig;
  pin: PinConfig;
  pattern: PatternConfig;
  recovery: RecoveryConfig;
};

export type PasswordResult = {
  password: string;
  type: PasswordType;
  entropyBits: number;
  strength: StrengthLabel;
  length: number;
};

export type PasswordDraft = {
  type: GeneratorMode;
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
    capitalization: Capitalization;
    useFullWords: boolean;
    separator: MemorableSeparator;
    minWordLength: string;
    maxWordLength: string;
    wordListId: string;
  };
  pin: {
    length: string;
    allowedDigits: string;
    excludedDigits: string;
    noRepeat: boolean;
  };
  pattern: {
    template: string;
    customSymbols: string;
    excludeAmbiguous: boolean;
    excludedCharacters: string;
  };
  recovery: {
    count: string;
    groups: string;
    groupLength: string;
    uppercase: boolean;
    lowercase: boolean;
    digits: boolean;
    excludeAmbiguous: boolean;
    separator: string;
    unique: boolean;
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
  | "allowedDigits"
  | "excludedDigits"
  | "noRepeat"
  | "type"
  | "minimumLength"
  | "maximumLength"
  | "minimumUppercase"
  | "minimumLowercase"
  | "minimumDigits"
  | "minimumSymbols"
  | "profileName"
  | "template"
  | "wordLength"
  | "wordList"
  | "capitalization"
  | "recoveryCount"
  | "recoveryGroups"
  | "recoveryGroupLength"
  | "recoveryAlphabet"
  | "recoverySeparator";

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

export type InteractiveRecovery = {
  config: PasswordConfig;
  warning: string | null;
  persistDefaults: boolean;
  allowSave: boolean;
};
