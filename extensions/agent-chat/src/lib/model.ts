export const PARAMETER_SPECS = {
  temperature: {
    label: "Temperature (0–2)",
    placeholder: "e.g. 0.7",
    wire: "temperature",
    min: 0,
    max: 2,
    integer: false,
  },
  topP: {
    label: "Top P (0–1)",
    placeholder: "e.g. 0.9",
    wire: "top_p",
    min: 0,
    max: 1,
    integer: false,
  },
  maxTokens: {
    label: "Max Tokens",
    placeholder: "e.g. 2048",
    wire: "max_tokens",
    min: 1,
    max: Number.MAX_SAFE_INTEGER,
    integer: true,
  },
  maxCompletionTokens: {
    label: "Max Completion Tokens",
    placeholder: "e.g. 2048",
    wire: "max_completion_tokens",
    min: 1,
    max: Number.MAX_SAFE_INTEGER,
    integer: true,
  },
  frequencyPenalty: {
    label: "Frequency Penalty (−2–2)",
    placeholder: "e.g. 0",
    wire: "frequency_penalty",
    min: -2,
    max: 2,
    integer: false,
  },
  presencePenalty: {
    label: "Presence Penalty (−2–2)",
    placeholder: "e.g. 0",
    wire: "presence_penalty",
    min: -2,
    max: 2,
    integer: false,
  },
} as const;
type NumericParameter = keyof typeof PARAMETER_SPECS;
export const numericParameters = Object.keys(
  PARAMETER_SPECS,
) as NumericParameter[];
export type ModelParameters = Partial<Record<NumericParameter, number>> & {
  thinking?: "enabled" | "disabled";
};
export type Pricing = {
  inputPerMillion?: number;
  cachedInputPerMillion?: number;
  outputPerMillion?: number;
};
export type TokenUsage = Readonly<{
  input: number;
  output: number;
  total: number;
  cachedInput?: number;
}>;
export type ModelOptions = {
  parameters?: ModelParameters;
  includeUsage?: boolean;
  pricing?: Pricing;
};
export type ChatConfig = ModelOptions & {
  endpoint: string;
  model: string;
  apiKey?: string;
  systemPrompt?: string;
};
export type Profile = ChatConfig & { id: string; name: string };
export const PREFERENCES_PROFILE_ID = "default";
export const DEFAULT_MODEL = "deepseek-flash";

export function completionURL(endpoint: string): string {
  let url: URL;
  try {
    url = new URL(endpoint.trim());
  } catch {
    throw new Error("Enter a valid HTTP(S) API endpoint.");
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.hash
  ) {
    throw new Error(
      "Use an HTTP(S) API endpoint without embedded credentials or a fragment.",
    );
  }
  const path = url.pathname.replace(/\/+$/, "");
  url.pathname = path.endsWith("/chat/completions")
    ? path
    : `${path}/chat/completions`;
  return url.toString();
}

// Only the official service hosts require a key here. Compatible servers may be anonymous.
export function missingApiKey({
  endpoint,
  apiKey,
}: Pick<ChatConfig, "endpoint" | "apiKey">): string | undefined {
  if (apiKey?.trim()) return;
  const hostname = new URL(completionURL(endpoint)).hostname.replace(/\.$/, "");
  if (hostname === "api.deepseek.com") return "DeepSeek requires an API key.";
  if (hostname === "api.openai.com") return "OpenAI requires an API key.";
}

export function isOfficialDeepSeek(endpoint: string): boolean {
  try {
    const url = new URL(completionURL(endpoint));
    return (
      url.origin === "https://api.deepseek.com" &&
      ["/chat/completions", "/v1/chat/completions"].includes(url.pathname)
    );
  } catch {
    return false;
  }
}

export function modelId(config: ChatConfig): string {
  const model = config.model.trim();
  if (!model) throw new Error("Set a model ID in the model configuration.");
  if (
    isOfficialDeepSeek(config.endpoint) &&
    ["deepseek-chat", "deepseek-reasoner"].includes(model)
  )
    return DEFAULT_MODEL;
  return model;
}

function validNumber(
  value: unknown,
  min: number,
  max: number,
  integer: boolean,
): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max &&
    (!integer || Number.isSafeInteger(value))
  );
}

function numberError(
  label: string,
  min: number,
  max: number,
  integer: boolean,
) {
  return new Error(
    `${label} must be ${integer ? "a whole number" : "a number"} ${max === Infinity ? `≥ ${min}` : `between ${min} and ${max}`}.`,
  );
}

export function optionalNumber(
  value: string | undefined,
  label: string,
  min: number,
  max = Infinity,
  integer = false,
): number | undefined {
  if (value === undefined || !value.trim()) return undefined;
  const number = Number(value);
  if (!validNumber(number, min, max, integer))
    throw numberError(label, min, max, integer);
  return number;
}

function validateParameters(p: ModelParameters = {}) {
  if (p.maxTokens !== undefined && p.maxCompletionTokens !== undefined)
    throw new Error("Configure Max Tokens or Max Completion Tokens, not both.");
  for (const key of numericParameters) {
    const spec = PARAMETER_SPECS[key];
    if (
      p[key] !== undefined &&
      !validNumber(p[key], spec.min, spec.max, spec.integer)
    )
      throw numberError(spec.label, spec.min, spec.max, spec.integer);
  }
  if (p.thinking !== undefined && !["enabled", "disabled"].includes(p.thinking))
    throw new Error("Invalid thinking mode.");
}

export function validateConfig(config: ChatConfig): void {
  if (
    typeof config.endpoint !== "string" ||
    typeof config.model !== "string" ||
    (config.apiKey !== undefined && typeof config.apiKey !== "string") ||
    (config.systemPrompt !== undefined &&
      typeof config.systemPrompt !== "string")
  )
    throw new Error("Invalid model configuration.");
  if (
    config.apiKey &&
    Array.from(config.apiKey.trim()).some(
      (char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) > 126,
    )
  )
    throw new Error(
      "API key must be a single line of printable ASCII characters.",
    );
  completionURL(config.endpoint);
  modelId(config);
  validateModelOptions(config);
}

export function validateModelOptions(config: ModelOptions): void {
  if (
    !config ||
    typeof config !== "object" ||
    Array.isArray(config) ||
    (config.includeUsage !== undefined &&
      typeof config.includeUsage !== "boolean")
  )
    throw new Error("Invalid model options.");
  if (
    config.parameters !== undefined &&
    (!config.parameters ||
      typeof config.parameters !== "object" ||
      Array.isArray(config.parameters))
  )
    throw new Error("Invalid model parameters.");
  validateParameters(config.parameters);
  if (config.pricing !== undefined) {
    if (
      !config.pricing ||
      typeof config.pricing !== "object" ||
      Array.isArray(config.pricing)
    )
      throw new Error("Invalid model pricing.");
    for (const key of [
      "inputPerMillion",
      "cachedInputPerMillion",
      "outputPerMillion",
    ] as const) {
      if (
        config.pricing[key] !== undefined &&
        !validNumber(config.pricing[key], 0, Infinity, false)
      )
        throw new Error("Model prices must be nonnegative numbers.");
    }
  }
}

export function requestParameters(config: ChatConfig) {
  validateConfig(config);
  const p = config.parameters ?? {};
  const oldModel = config.model.trim();
  const thinking =
    p.thinking ??
    (oldModel === "deepseek-chat"
      ? "disabled"
      : oldModel === "deepseek-reasoner"
        ? "enabled"
        : undefined);
  return {
    ...Object.fromEntries(
      numericParameters
        .filter((key) => p[key] !== undefined)
        .map((key) => [PARAMETER_SPECS[key].wire, p[key]]),
    ),
    ...(isOfficialDeepSeek(config.endpoint) && thinking
      ? { thinking: { type: thinking } }
      : {}),
    ...(config.includeUsage ? { stream_options: { include_usage: true } } : {}),
  };
}

export type ParameterFields = Partial<Record<NumericParameter, string>> & {
  thinking?: string;
  inputPrice?: string;
  cachedInputPrice?: string;
  outputPrice?: string;
  includeUsage?: boolean;
};

export function parseOptions(fields: ParameterFields): ModelOptions {
  const parameters: ModelParameters = {};
  for (const key of numericParameters) {
    const spec = PARAMETER_SPECS[key];
    parameters[key] = optionalNumber(
      fields[key],
      spec.label,
      spec.min,
      spec.max,
      spec.integer,
    );
  }
  if (fields.thinking === "enabled" || fields.thinking === "disabled")
    parameters.thinking = fields.thinking;
  validateParameters(parameters);
  return {
    parameters,
    pricing: {
      inputPerMillion: optionalNumber(fields.inputPrice, "Input Price", 0),
      cachedInputPerMillion: optionalNumber(
        fields.cachedInputPrice,
        "Cached Input Price",
        0,
      ),
      outputPerMillion: optionalNumber(fields.outputPrice, "Output Price", 0),
    },
    includeUsage: fields.includeUsage ?? true,
  };
}

export function estimateCost(
  usage: TokenUsage | undefined,
  pricing: Pricing | undefined,
): number | undefined {
  if (
    !usage ||
    pricing?.inputPerMillion === undefined ||
    pricing.outputPerMillion === undefined
  )
    return undefined;
  const cached =
    pricing.cachedInputPerMillion === undefined
      ? 0
      : Math.min(usage.input, usage.cachedInput ?? 0);
  const estimate =
    ((usage.input - cached) * pricing.inputPerMillion +
      cached * (pricing.cachedInputPerMillion ?? 0) +
      usage.output * pricing.outputPerMillion) /
    1_000_000;
  return Number.isFinite(estimate) ? estimate : undefined;
}

// Never carry an existing credential over to a newly edited endpoint by accident.
export function editedApiKey(
  previous: ChatConfig | undefined,
  endpoint: string,
  enteredKey: string | undefined,
  remove: boolean,
): string | undefined {
  if (remove) return undefined;
  if (enteredKey?.trim()) return enteredKey.trim();
  if (!previous || completionURL(previous.endpoint) !== completionURL(endpoint))
    return undefined;
  return previous.apiKey;
}
