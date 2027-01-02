import { z } from "zod";

import { getRemainingPercentOrNull } from "../agents/format.ts";
import { httpFetch } from "../agents/http.ts";
import { quotaNumber, type QuotaResult, type QuotaSummary } from "../agents/quota-data.ts";

const windowSchema = z.object({
  remaining_percent: quotaNumber.pipe(z.number().min(0).max(100)),
  resets_at: z.string().nullish(),
});
const balanceSchema = z.object({
  included: z
    .object({
      session: windowSchema.nullish(),
      weekly: windowSchema.nullish(),
      balance_usd: quotaNumber.nullish(),
      allowance_usd: quotaNumber.nullish(),
      period: z.object({ until: z.string().nullish() }).nullish(),
    })
    .nullish(),
  purchased: z.object({ balance_usd: quotaNumber }).nullish(),
});
const localSchema = z.object({
  models: z.array(
    z.object({
      name: z.string().min(1),
      size: z.number().nonnegative(),
      size_vram: z.number().nonnegative().optional(),
    }),
  ),
});

function dollars(value: number): string {
  return "$" + value.toFixed(2);
}

export function parseOllamaBalance(data: unknown): QuotaResult {
  const result = balanceSchema.safeParse(data);
  const invalid = {
    usage: null,
    error: { type: "parse_error", message: "Ollama returned no usable credit or quota data." },
  } as const;
  if (!result.success) return invalid;
  const { included, purchased } = result.data;
  const usage: QuotaSummary = { plan: "Cloud", windows: [], extras: [] };
  for (const [label, meter] of [
    ["Session", included?.session],
    ["Weekly", included?.weekly],
  ] as const) {
    if (meter) usage.windows.push({ label, remaining: meter.remaining_percent, resetsAt: meter.resets_at });
  }
  const balance = included?.balance_usd;
  const allowance = included?.allowance_usd;
  if (balance != null) {
    const monthly = getRemainingPercentOrNull(balance, allowance ?? 0);
    if (monthly !== null && !usage.windows.length)
      usage.windows.push({ label: "Monthly", remaining: monthly, resetsAt: included?.period?.until });
    usage.extras?.push({
      label: "Included Balance",
      value: allowance && allowance > 0 ? `${dollars(balance)} / ${dollars(allowance)}` : dollars(balance),
    });
    usage.fallback = dollars(balance);
  }
  if (purchased) {
    usage.extras?.push({ label: "Purchased Credits", value: dollars(purchased.balance_usd) });
    usage.purchased = purchased.balance_usd;
    usage.fallback = dollars(purchased.balance_usd);
  }
  if (!usage.windows.length && !usage.extras?.length) return invalid;
  return { usage, error: null };
}

export function parseLocalModels(data: unknown): QuotaResult {
  const result = localSchema.safeParse(data);
  if (!result.success)
    return {
      usage: null,
      error: { type: "parse_error", message: "Ollama returned an invalid list of running models." },
    };
  const models = result.data.models;
  const gib = (bytes: number): string => `${(bytes / 2 ** 30).toFixed(2)} GiB`;
  const extras = [{ label: "Loaded Models", value: String(models.length) }];
  if (models.length) {
    extras.push({ label: "Model Memory", value: gib(models.reduce((total, m) => total + m.size, 0)) });
    if (models.every((m) => m.size_vram !== undefined))
      extras.push({ label: "VRAM", value: gib(models.reduce((total, m) => total + (m.size_vram ?? 0), 0)) });
    for (const model of models) extras.push({ label: model.name, value: gib(model.size) });
  }
  return {
    usage: {
      plan: "Local",
      memory: models.reduce((total, m) => total + m.size, 0) / 2 ** 30,
      windows: [],
      extras,
      fallback: models.length ? `${models.length} loaded` : "Idle",
    },
    error: null,
  };
}

export async function fetchOllamaUsage(key: string): Promise<QuotaResult> {
  if (key) {
    const message = "Check your Ollama Cloud API key in extension preferences.";
    const { data, error } = await httpFetch({
      url: "https://ollama.com/api/balance",
      token: key,
      unauthorizedMessage: message,
      forbiddenMessage: message,
    });
    return error ? { usage: null, error } : parseOllamaBalance(data);
  }
  // Keep local model names and requests on loopback, even with a system proxy.
  try {
    const response = await fetch("http://127.0.0.1:11434/api/ps", {
      signal: AbortSignal.timeout(2000),
      redirect: "error",
    });
    if (response.ok) return parseLocalModels(await response.json());
  } catch {
    // A stopped or missing local daemon is expected without a cloud account.
  }
  return {
    usage: null,
    error: {
      type: "not_configured",
      message: "Open the Ollama app or run `ollama serve`, or add an Ollama Cloud API key in extension preferences.",
    },
  };
}
