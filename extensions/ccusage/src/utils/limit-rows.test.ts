import { describe, expect, it } from "@jest/globals";
import { UsageLimitDataSchema, type UsageLimitData } from "../types/usage-types";
import { getLimitRows, getRemainingPercent } from "./limit-rows";

const SESSION_RESET = "2026-08-28T09:00:00Z";
const WEEKLY_RESET = "2026-08-31T06:00:00Z";

const baseData: UsageLimitData = {
  five_hour: { utilization: 42.4, resets_at: SESSION_RESET },
  seven_day: { utilization: 38.1, resets_at: WEEKLY_RESET },
};

const livePayload: UsageLimitData = {
  ...baseData,
  seven_day_sonnet: null,
  seven_day_opus: null,
  limits: [
    {
      kind: "session",
      group: "session",
      percent: 42,
      severity: "normal",
      resets_at: SESSION_RESET,
      scope: null,
      is_active: true,
    },
    {
      kind: "weekly_all",
      group: "weekly",
      percent: 38,
      severity: "normal",
      resets_at: WEEKLY_RESET,
      scope: null,
      is_active: false,
    },
    {
      kind: "weekly_scoped",
      group: "weekly",
      percent: 15,
      severity: "normal",
      resets_at: WEEKLY_RESET,
      scope: { model: { id: null, display_name: "Fable" }, surface: null },
      is_active: false,
    },
  ],
};

const scopedRows = (data: UsageLimitData) => getLimitRows(data).filter((row) => row.period !== null);

describe("getLimitRows", () => {
  it("returns the account totals first, then the per-model windows", () => {
    expect(getLimitRows(livePayload).map((row) => row.label)).toEqual(["5-Hour", "7-Day", "Fable"]);
  });

  it("keeps the fractional utilization the account totals report", () => {
    const [fiveHour, sevenDay] = getLimitRows(livePayload);

    expect(fiveHour.utilization).toBe(42.4);
    expect(fiveHour.decimals).toBe(1);
    expect(sevenDay.utilization).toBe(38.1);
  });

  it("takes the account totals from the flat fields, not their rounded limits[] counterparts", () => {
    const rounded = getLimitRows(livePayload).filter((row) => row.utilization === 42 || row.utilization === 38);

    expect(rounded).toEqual([]);
  });

  it("marks the account totals with their window length and no period", () => {
    const [fiveHour, sevenDay] = getLimitRows(livePayload);

    expect(fiveHour).toMatchObject({ period: null, windowHours: 5 });
    expect(sevenDay).toMatchObject({ period: null, windowHours: 7 * 24 });
  });

  it("reports a per-model window with the period the response gives it", () => {
    expect(scopedRows(livePayload)).toEqual([
      {
        key: "weekly:Fable",
        label: "Fable",
        period: "weekly",
        utilization: 15,
        decimals: 0,
        resets_at: WEEKLY_RESET,
        windowHours: null,
      },
    ]);
  });

  it("projects usage only across windows whose length is known", () => {
    expect(getLimitRows(livePayload).map((row) => row.windowHours)).toEqual([5, 7 * 24, null]);
  });

  it("excludes the session and weekly_all entries, which name no model", () => {
    expect(scopedRows(livePayload).map((row) => row.label)).toEqual(["Fable"]);
  });

  it("excludes the unlabeled codenamed windows the response also carries", () => {
    const withCodenames: UsageLimitData = {
      ...livePayload,
      limits: [
        ...(livePayload.limits ?? []),
        { kind: "nimbus_quill", group: "weekly", percent: 0, resets_at: null, scope: null },
        { kind: "seven_day_omelette", group: "weekly", percent: 0, resets_at: null, scope: null },
      ],
    };

    expect(scopedRows(withCodenames).map((row) => row.label)).toEqual(["Fable"]);
  });

  it("ignores a scoped entry whose model carries no display name", () => {
    expect(
      scopedRows({
        ...baseData,
        limits: [{ kind: "weekly_scoped", group: "weekly", percent: 9, resets_at: WEEKLY_RESET, scope: {} }],
      }),
    ).toEqual([]);
  });

  it("keeps a model-scoped window whose period the API does not send today", () => {
    expect(
      scopedRows({
        ...baseData,
        limits: [
          {
            kind: "session_scoped",
            group: "session",
            percent: 7,
            resets_at: SESSION_RESET,
            scope: { model: { id: null, display_name: "Fable" } },
          },
        ],
      }),
    ).toMatchObject([{ label: "Fable", period: "session", utilization: 7 }]);
  });

  it("reports the flat-field models when the payload has no limits array", () => {
    expect(
      scopedRows({
        ...baseData,
        seven_day_sonnet: { utilization: 45, resets_at: WEEKLY_RESET },
        seven_day_opus: { utilization: 82, resets_at: WEEKLY_RESET },
      }),
    ).toMatchObject([
      { label: "Sonnet", period: "weekly", utilization: 45, decimals: 1 },
      { label: "Opus", period: "weekly", utilization: 82, decimals: 1 },
    ]);
  });

  it("reports a flat-field model when the limits array names none", () => {
    expect(
      scopedRows({
        ...baseData,
        seven_day_opus: { utilization: 82, resets_at: WEEKLY_RESET },
        limits: [{ kind: "weekly_all", group: "weekly", percent: 38, resets_at: WEEKLY_RESET, scope: null }],
      }),
    ).toMatchObject([{ label: "Opus", utilization: 82 }]);
  });

  it("renders a model the limits array names once, not again from its flat field", () => {
    expect(
      scopedRows({
        ...baseData,
        seven_day_opus: { utilization: 82.4, resets_at: WEEKLY_RESET },
        limits: [
          {
            kind: "weekly_scoped",
            group: "weekly",
            percent: 80,
            resets_at: WEEKLY_RESET,
            scope: { model: { id: null, display_name: "Opus" } },
          },
        ],
      }),
    ).toMatchObject([{ label: "Opus", utilization: 80, decimals: 0 }]);
  });

  it("keeps the weekly flat-field row when the limits array scopes that model to another period", () => {
    expect(
      scopedRows({
        ...baseData,
        seven_day_opus: { utilization: 82.4, resets_at: WEEKLY_RESET },
        limits: [
          {
            kind: "session_scoped",
            group: "session",
            percent: 7,
            resets_at: SESSION_RESET,
            scope: { model: { id: null, display_name: "Opus" } },
          },
        ],
      }),
    ).toMatchObject([
      { label: "Opus", period: "session", utilization: 7 },
      { label: "Opus", period: "weekly", utilization: 82.4 },
    ]);
  });

  it("keeps a flat-field model the limits array does not name", () => {
    expect(
      scopedRows({
        ...livePayload,
        seven_day_sonnet: { utilization: 45, resets_at: WEEKLY_RESET },
        seven_day_opus: { utilization: 82, resets_at: WEEKLY_RESET },
      }).map((row) => row.label),
    ).toEqual(["Fable", "Sonnet", "Opus"]);
  });

  it("returns only the account totals for a payload with neither scoped shape", () => {
    expect(getLimitRows(baseData).map((row) => row.label)).toEqual(["5-Hour", "7-Day"]);
  });

  it("gives every row a distinct key", () => {
    const keys = getLimitRows(livePayload).map((row) => row.key);

    expect(new Set(keys).size).toBe(keys.length);
  });

  it("returns nothing for null", () => {
    expect(getLimitRows(null)).toEqual([]);
  });

  it.each<{ name: string; data: UsageLimitData; keys: string[] }>([
    { name: "five_hour", data: { ...baseData, five_hour: null }, keys: ["seven_day"] },
    { name: "seven_day", data: { ...baseData, seven_day: null }, keys: ["five_hour"] },
  ])("omits the $name total when the plan has none", ({ data, keys }) => {
    expect(getLimitRows(data).map((row) => row.key)).toEqual(keys);
  });
});

describe("getLimitRows for a credit-billed account", () => {
  // Shape the API returns for an Enterprise account with no 5-hour or 7-day window.
  const creditPayload: UsageLimitData = {
    five_hour: null,
    seven_day: null,
    limits: [],
    extra_usage: {
      is_enabled: true,
      used_credits: 30072,
      monthly_limit: 150000,
      utilization: 20.1,
      currency: "USD",
      decimal_places: 2,
    },
  };

  it("falls back to one monthly usage-credits row", () => {
    const rows = getLimitRows(creditPayload);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      key: "extra_usage",
      label: "Usage Credits",
      period: "monthly",
      utilization: 20.1,
      resets_at: null,
      windowHours: null,
      detail: "$300.72 of $1,500.00",
      valueLabel: "$301",
      remainingLabel: "$1.2K",
      limitLabel: "$1,500.00",
    });
  });

  it("never reports a negative amount left when spend passes the cap", () => {
    const rows = getLimitRows({
      ...creditPayload,
      extra_usage: { is_enabled: true, used_credits: 160000, monthly_limit: 150000 },
    });

    expect(rows[0].remainingLabel).toBe("$0");
  });

  it("computes the utilization when the API does not send one", () => {
    const rows = getLimitRows({
      ...creditPayload,
      extra_usage: { is_enabled: true, used_credits: 7500, monthly_limit: 150000 },
    });

    expect(rows[0].utilization).toBeCloseTo(5, 5);
    expect(rows[0].detail).toBe("$75.00 of $1,500.00");
  });

  it("returns no row when credits are disabled or uncapped", () => {
    expect(
      getLimitRows({ ...creditPayload, extra_usage: { ...creditPayload.extra_usage!, is_enabled: false } }),
    ).toEqual([]);
    expect(
      getLimitRows({ ...creditPayload, extra_usage: { is_enabled: true, used_credits: 100, monthly_limit: null } }),
    ).toEqual([]);
  });

  it("leaves accounts that have windows unchanged", () => {
    const rows = getLimitRows({ ...baseData, extra_usage: creditPayload.extra_usage });

    expect(rows.map((row) => row.key)).toEqual(["five_hour", "seven_day"]);
  });
});

describe("getLimitRows credit row edge cases", () => {
  const credits = (extra: Partial<NonNullable<UsageLimitData["extra_usage"]>>): UsageLimitData => ({
    five_hour: null,
    seven_day: null,
    limits: [],
    extra_usage: { is_enabled: true, used_credits: 30072, monthly_limit: 150000, ...extra },
  });

  it.each([-1, 2.5, 21, 100, Number.NaN, Number.POSITIVE_INFINITY])(
    "does not throw when decimal_places is %p",
    (decimalPlaces) => {
      const [row] = getLimitRows(credits({ decimal_places: decimalPlaces }));

      expect(row.detail).toMatch(/of/);
    },
  );

  it("clamps decimal_places into 0 to 20", () => {
    expect(getLimitRows(credits({ decimal_places: -3 }))[0].limitLabel).toBe("$150,000");
    expect(getLimitRows(credits({ decimal_places: 40 }))[0].limitLabel).toBe(
      getLimitRows(credits({ decimal_places: 20 }))[0].limitLabel,
    );
  });

  it("shows no dollar amounts when the API sends no spend, but keeps the percentage it reports", () => {
    const [row] = getLimitRows(credits({ used_credits: null, utilization: 12.34 }));

    expect(row).toMatchObject({ key: "extra_usage", utilization: 12.3 });
    expect(row.detail).toBeUndefined();
    expect(row.valueLabel).toBeUndefined();
    expect(row.remainingLabel).toBeUndefined();
  });

  it("returns no row when the spend and the percentage are both unknown", () => {
    expect(getLimitRows(credits({ used_credits: null }))).toEqual([]);
  });

  it("still shows $0.00 for a genuine zero spend", () => {
    expect(getLimitRows(credits({ used_credits: 0 }))[0].detail).toBe("$0.00 of $1,500.00");
  });
});

describe("getRemainingPercent", () => {
  it("is what is left of the limit", () => {
    expect(getRemainingPercent(42.5)).toBe(57.5);
  });

  it("never goes negative when spend passes the cap", () => {
    expect(getRemainingPercent(107)).toBe(0);
  });
});

describe("UsageLimitDataSchema extra_usage.decimal_places", () => {
  const parse = (decimalPlaces: unknown) =>
    UsageLimitDataSchema.parse({
      five_hour: null,
      seven_day: null,
      extra_usage: {
        is_enabled: true,
        used_credits: 30072,
        monthly_limit: 150000,
        decimal_places: decimalPlaces,
      },
    });

  it.each([-1, 2.5, 5, 21])("drops %p so the default applies", (value) => {
    expect(parse(value).extra_usage?.decimal_places).toBeNull();
    expect(getLimitRows(parse(value))[0].detail).toBe("$300.72 of $1,500.00");
  });

  it.each([0, 2, 4])("keeps %p", (value) => {
    expect(parse(value).extra_usage?.decimal_places).toBe(value);
  });
});
