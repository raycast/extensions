import { describe, it, expect, beforeEach, afterEach } from "@jest/globals";
import { SessionData } from "../types/usage-types";
import {
  calculateCostBreakdown,
  calculateEfficiencyMetrics,
  calculateModelUsage,
  calculateMonthlyProjection,
} from "./usage-calculator";

type Breakdown = SessionData["modelBreakdowns"][number];

const breakdown = (modelName: string, cost: number, outputTokens: number): Breakdown => ({
  modelName,
  inputTokens: 1_000,
  outputTokens,
  cacheCreationTokens: 200_000,
  cacheReadTokens: 3_000_000,
  cost,
});

// ccusage lists a session's models by cost, the highest first.
const session = (sessionId: string, modelBreakdowns: Breakdown[]): SessionData => {
  const sum = (key: Exclude<keyof Breakdown, "modelName">) =>
    modelBreakdowns.reduce((total, model) => total + model[key], 0);
  const tokens = {
    inputTokens: sum("inputTokens"),
    outputTokens: sum("outputTokens"),
    cacheCreationTokens: sum("cacheCreationTokens"),
    cacheReadTokens: sum("cacheReadTokens"),
  };
  return {
    sessionId,
    ...tokens,
    totalTokens: Object.values(tokens).reduce((total, count) => total + count, 0),
    totalCost: sum("cost"),
    modelsUsed: modelBreakdowns.map((model) => model.modelName),
    modelBreakdowns,
  };
};

const sessions = [
  session("a", [breakdown("opus", 30, 200_000), breakdown("sonnet", 16, 400_000), breakdown("haiku", 4, 50_000)]),
  session("b", [breakdown("opus", 8, 50_000), breakdown("sonnet", 4, 100_000)]),
  session("c", [breakdown("sonnet", 4, 100_000)]),
];

describe("calculateModelUsage", () => {
  it("gives each model of a session its own cost and tokens", () => {
    const usage = Object.fromEntries(calculateModelUsage(sessions).map((model) => [model.model, model]));

    expect(usage).toEqual({
      sonnet: {
        model: "sonnet",
        inputTokens: 3_000,
        outputTokens: 600_000,
        totalTokens: 10_203_000,
        totalCost: 24,
        sessionCount: 3,
      },
      opus: {
        model: "opus",
        inputTokens: 2_000,
        outputTokens: 250_000,
        totalTokens: 6_652_000,
        totalCost: 38,
        sessionCount: 2,
      },
      haiku: {
        model: "haiku",
        inputTokens: 1_000,
        outputTokens: 50_000,
        totalTokens: 3_251_000,
        totalCost: 4,
        sessionCount: 1,
      },
    });
  });

  it("shares out the whole cost, the model with most tokens first", () => {
    expect(calculateCostBreakdown(calculateModelUsage(sessions))).toEqual({
      totalCost: 66,
      breakdown: [
        { model: "sonnet", totalCost: 24, percentage: "36.4%" },
        { model: "opus", totalCost: 38, percentage: "57.6%" },
        { model: "haiku", totalCost: 4, percentage: "6.1%" },
      ],
    });
  });

  it("uses the session's totals when it has no breakdown", () => {
    const old = { ...session("old", [breakdown("opus", 5, 1_000)]), modelBreakdowns: [] };
    const nameless = { ...old, modelsUsed: [] };

    expect(calculateModelUsage([old, nameless])).toEqual([
      expect.objectContaining({ model: "opus", totalCost: 5, totalTokens: 3_202_000, sessionCount: 1 }),
      expect.objectContaining({ model: "unknown", totalCost: 5, totalTokens: 3_202_000, sessionCount: 1 }),
    ]);
  });
});

describe("calculateEfficiencyMetrics", () => {
  it("compares the models on their own cost per output token", () => {
    // Haiku $4 for 50k output is $80 per million, Sonnet $8 for 400k is $20, Opus $30 for 200k is $150.
    const mixed = [
      session("a", [breakdown("opus", 30, 200_000), breakdown("sonnet", 8, 400_000)]),
      session("b", [breakdown("haiku", 4, 50_000)]),
    ];

    expect(calculateEfficiencyMetrics(mixed).mostEfficientModel).toBe("sonnet");
  });
});

describe("calculateMonthlyProjection", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it("extrapolates monthly cost from daily average", () => {
    jest.setSystemTime(new Date(2025, 1, 15)); // Feb 15 (28-day month)

    const result = calculateMonthlyProjection(150);

    expect(result.dailyAverage).toBeCloseTo(10);
    expect(result.projectedMonthlyCost).toBeCloseTo(280);
  });

  it("returns actual spend at end of month", () => {
    jest.setSystemTime(new Date(2025, 4, 31)); // May 31 (31-day month)

    const result = calculateMonthlyProjection(310);

    expect(result.dailyAverage).toBeCloseTo(10);
    expect(result.projectedMonthlyCost).toBeCloseTo(310);
  });

  it("projects from a single day of data", () => {
    jest.setSystemTime(new Date(2025, 0, 1)); // Jan 1 (31-day month)

    const result = calculateMonthlyProjection(5);

    expect(result.dailyAverage).toBeCloseTo(5);
    expect(result.projectedMonthlyCost).toBeCloseTo(155);
  });
});
