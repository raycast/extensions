// https://vercel.com/docs/ai-gateway/token-pass#featured-models-and-providers
// The catalog's open-weights tag also includes models and variants outside the pass.
export const tokenPassModels = [
  "moonshotai/kimi-k3",
  "moonshotai/kimi-k3.1-pro",
  "zai/glm-5.3",
  "zai/glm-5.3-flash",
  "deepseek/deepseek-v4.1-flash",
  "deepseek/deepseek-v4.1-flash-1017",
  "deepseek/deepseek-v4.1-flash-1214",
  "amazon/ergo-1.0",
];

export function commandModels({ tokenPassOnly, AI_MODEL }: { tokenPassOnly: boolean; AI_MODEL: string }) {
  if (tokenPassOnly) return tokenPassModels;
  return (AI_MODEL || "openai/gpt-oss-120b")
    .split(",")
    .map((model) => model.trim())
    .filter(Boolean);
}

export function routingOptions(model: string, tokenPassOnly = false) {
  if (!tokenPassOnly) return undefined;
  // A saved chat or stale model picker can still reference the previous catalog.
  if (!tokenPassModels.includes(model)) {
    throw new Error("Select a Token Pass model or turn off Token Pass only in extension preferences.");
  }
  return { gateway: { only: ["token-pass"] } };
}
