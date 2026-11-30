import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ModelInfo, ProviderInfo } from "@opencode/client";
import { buildCatalogEntries, buildRegisteredModels, isLocalModel, parseModelId } from "../lib/catalog.ts";
import { OpenCodeModelsError } from "../lib/errors.ts";

function makeModel(overrides: Partial<ModelInfo> = {}): ModelInfo {
  return {
    id: "gemini-4-hydrogen",
    modelID: "gemini-4-hydrogen",
    providerID: "github-copilot",
    name: "Gemini 4 Hydrogen",
    capabilities: {
      tools: true,
      input: ["text", "image"],
      output: ["text"],
      temperature: true,
    },
    variants: [],
    time: { released: 1_750_000_000_000 },
    cost: [
      {
        input: 2,
        output: 10,
        cache: { read: 0.2, write: 2 },
      },
    ],
    status: "active",
    enabled: true,
    limit: { context: 200_000, output: 16_384 },
    ...overrides,
  };
}

function makeProvider(overrides: Partial<ProviderInfo> = {}): ProviderInfo {
  return {
    id: "github-copilot",
    name: "GitHub Copilot",
    activation: "enabled",
    package: "@ai-sdk/openai-compatible",
    ...overrides,
  };
}

describe("catalog mapping", () => {
  it("parses valid model IDs and rejects malformed ones", () => {
    assert.deepEqual(parseModelId("github-copilot/gemini-4-hydrogen"), {
      providerID: "github-copilot",
      id: "gemini-4-hydrogen",
    });
    assert.deepEqual(parseModelId("openrouter/anthropic/claude-sonnet-4"), {
      providerID: "openrouter",
      id: "anthropic/claude-sonnet-4",
    });
    assert.throws(
      () => parseModelId("missing-slash"),
      (err) => err instanceof OpenCodeModelsError && err.code === "invalid_model",
    );
  });

  it("formats titles as Model Name (Provider), filters disabled/deprecated, and sorts default first", () => {
    const models: ModelInfo[] = [
      makeModel({
        id: "old-model",
        modelID: "old-model",
        name: "Old Model",
        time: { released: 1_600_000_000_000 },
      }),
      makeModel({
        id: "deprecated-model",
        modelID: "deprecated-model",
        name: "Deprecated",
        status: "deprecated",
      }),
      makeModel({
        id: "disabled-model",
        modelID: "disabled-model",
        name: "Disabled",
        enabled: false,
      }),
      makeModel({
        id: "embed-model",
        modelID: "embed-model",
        name: "Embedding",
        type: "embedding",
      }),
      makeModel({
        id: "grok-4",
        modelID: "grok-4",
        providerID: "xai",
        name: "Grok 4",
        time: { released: 1_760_000_000_000 },
        cost: [],
      }),
    ];

    const providers: ProviderInfo[] = [makeProvider(), makeProvider({ id: "xai", name: "xAI" })];

    const entries = buildCatalogEntries(
      models,
      providers,
      { providerID: "github-copilot", id: "old-model" },
      { disabledProviders: ["xai"], disabledModels: [] },
    );

    assert.equal(entries.length, 2);
    assert.equal(entries[0].id, "github-copilot/old-model");
    assert.equal(entries[0].title, "Old Model (GitHub Copilot)");
    assert.equal(entries[0].description, "$2 in · $10 out / 1M · Default");
    assert.equal(entries[0].isEnabledInRaycast, true);

    assert.equal(entries[1].id, "xai/grok-4");
    assert.equal(entries[1].title, "Grok 4 (xAI)");
    assert.equal(entries[1].isEnabledInRaycast, false);
    assert.equal(entries[1].isProviderDisabled, true);

    const registered = buildRegisteredModels(entries);
    assert.equal(registered.length, 1);
    assert.equal(registered[0].id, "github-copilot/old-model");
    assert.equal(registered[0].contextWindow, 200_000);
  });

  it("maps vision GIF exclusion for xAI and reasoning variants + temperature guard", () => {
    const xaiVision = makeModel({
      id: "grok-vision",
      providerID: "xai",
      name: "Grok Vision",
      capabilities: { tools: true, input: ["text", "image"], output: ["text"] },
    });
    const reasoningModel = makeModel({
      id: "o4-mini",
      name: "o4 mini",
      variants: [{ id: "low" }, { id: "medium" }, { id: "high" }],
    });

    const entries = buildCatalogEntries(
      [xaiVision, reasoningModel],
      [makeProvider(), makeProvider({ id: "xai", name: "xAI" })],
    );
    const xaiEntry = entries.find((e) => e.id === "xai/grok-vision");
    const reasoningEntry = entries.find((e) => e.id === "github-copilot/o4-mini");

    assert.deepEqual(xaiEntry?.capabilities.vision?.mediaTypes, ["image/png", "image/jpeg", "image/webp"]);
    assert.deepEqual(reasoningEntry?.capabilities.vision?.mediaTypes, [
      "image/png",
      "image/jpeg",
      "image/webp",
      "image/gif",
    ]);
    assert.deepEqual(reasoningEntry?.capabilities.reasoningEffort, {
      supported: true,
      options: ["low", "medium", "high"],
      default: "medium",
    });
    assert.equal(reasoningEntry?.capabilities.temperature?.supported, false);
    assert.equal(xaiEntry?.capabilities.temperature?.supported, true);
  });

  it("identifies local models via provider ID or loopback baseURL", () => {
    assert.equal(isLocalModel(makeModel({ providerID: "ollama" })), true);
    assert.equal(
      isLocalModel(
        makeModel({ providerID: "custom" }),
        makeProvider({ id: "custom", settings: { baseURL: "http://127.0.0.1:11434/v1" } }),
      ),
      true,
    );
    assert.equal(
      isLocalModel(
        makeModel({ providerID: "custom" }),
        makeProvider({ id: "custom", settings: { baseURL: "https://api.example.com/v1" } }),
      ),
      false,
    );
  });
});
