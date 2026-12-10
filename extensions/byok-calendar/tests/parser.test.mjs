import assert from "node:assert/strict";
import test from "node:test";
import { parseStrictDateInput, resolveCalendarSelection } from "../dist-test/date-utils.js";
import {
  buildOpenAICompatibleBody,
  extractJSONObject,
  getEffectiveModel,
  getScopedApiKey,
  normalizeParsedEvent,
  validateCustomBaseUrl,
} from "../dist-test/llm.js";
import { computeStableTimeAxis, detectConflicts, renderEventVisualization } from "../dist-test/viz.js";

test("extractJSONObject handles plain JSON, markdown fences, and extra prose", () => {
  const plain = extractJSONObject('{"title":"Lunch","isAllDay":false}');
  assert.equal(plain.title, "Lunch");

  const fenced = extractJSONObject('```json\n{"title":"Dentist","alertMinutes":30}\n```');
  assert.equal(fenced.title, "Dentist");
  assert.equal(fenced.alertMinutes, 30);

  const wrapped = extractJSONObject('Here is your event:\n{"title":"Flight","location":"SFO"}\nDone!');
  assert.equal(wrapped.location, "SFO");
});

test("normalizeParsedEvent rejects malformed responses and invalid dates", () => {
  assert.throws(() => normalizeParsedEvent({}, 60, null), /title/i);

  assert.throws(
    () =>
      normalizeParsedEvent(
        {
          title: "Bad bool",
          startDate: "2026-12-17T10:00:00+08:00",
          isAllDay: "false",
        },
        60,
        null,
      ),
    /boolean isAllDay/i,
  );

  assert.throws(
    () =>
      normalizeParsedEvent(
        {
          title: "Impossible date",
          startDate: "2027-02-30",
          isAllDay: true,
        },
        60,
        null,
      ),
    /invalid startDate/i,
  );

  assert.throws(
    () =>
      normalizeParsedEvent(
        {
          title: "Inverted times",
          startDate: "2026-12-17T14:00:00+08:00",
          endDate: "2026-12-17T13:00:00+08:00",
          isAllDay: false,
        },
        60,
        null,
      ),
    /not after startDate/i,
  );
});

test("normalizeParsedEvent applies default duration only when endDate is omitted", () => {
  const timed = normalizeParsedEvent(
    {
      title: "Team Sync",
      startDate: "2026-12-17T14:00:00+08:00",
      endDate: null,
      isAllDay: false,
      alertMinutes: 15,
    },
    45,
    10,
  );
  assert.equal(timed.title, "Team Sync");
  assert.equal(timed.isAllDay, false);
  assert.equal(timed.alertMinutes, 15);
  const s = new Date(timed.startDate).getTime();
  const e = new Date(timed.endDate).getTime();
  assert.equal(e - s, 45 * 60_000);

  const allDay = normalizeParsedEvent(
    {
      title: "Offsite",
      startDate: "2026-12-20",
      endDate: "2026-12-22",
      isAllDay: true,
    },
    60,
    null,
  );
  assert.equal(allDay.isAllDay, true);
  assert.equal(allDay.startDate, "2026-12-20");
  assert.equal(allDay.endDate, "2026-12-22");
  assert.equal(allDay.alertMinutes, null);
});

test("parseStrictDateInput rejects rolled-over calendar dates", () => {
  assert.equal(parseStrictDateInput("2027-02-30", true), null);
  assert.equal(parseStrictDateInput("2027-02-29T10:00:00+08:00", false), null);
  assert.equal(parseStrictDateInput("2026-04-31", true), null);

  const validLeap = parseStrictDateInput("2028-02-29", true);
  assert.ok(validLeap);
  assert.equal(validLeap.getFullYear(), 2028);
  assert.equal(validLeap.getMonth(), 1);
  assert.equal(validLeap.getDate(), 29);
});

test("getEffectiveModel resolves provider defaults, presets, OpenRouter prefixing, and overrides", () => {
  const basePrefs = {
    provider: "openai",
    modelPreset: "auto",
    model: "",
    defaultDurationMinutes: "60",
    defaultAlertMinutes: "none",
  };
  assert.equal(getEffectiveModel(basePrefs), "gpt-6-luna");
  assert.equal(getEffectiveModel({ ...basePrefs, provider: "gemini" }), "gemini-2.5-flash-lite");
  assert.equal(getEffectiveModel({ ...basePrefs, provider: "anthropic" }), "claude-haiku-4-5");
  assert.equal(getEffectiveModel({ ...basePrefs, provider: "openrouter" }), "openai/gpt-6-luna");
  assert.equal(
    getEffectiveModel({ ...basePrefs, provider: "openrouter", modelPreset: "gemini-3-flash" }),
    "google/gemini-3-flash",
  );
  assert.equal(getEffectiveModel({ ...basePrefs, provider: "openai", modelPreset: "gpt-6.1-terra" }), "gpt-6.1-terra");
  assert.equal(
    getEffectiveModel({ ...basePrefs, provider: "openai", modelPreset: "gpt-6.1-terra", model: "my-custom-id" }),
    "my-custom-id",
  );
});

test("getScopedApiKey never leaks another provider's key", () => {
  const prefs = {
    provider: "custom",
    openaiApiKey: "sk-openai-secret",
    anthropicApiKey: "sk-ant-secret",
    geminiApiKey: "AIza-secret",
    openrouterApiKey: "sk-or-secret",
    customApiKey: "",
    defaultDurationMinutes: "60",
    defaultAlertMinutes: "none",
  };
  assert.equal(getScopedApiKey(prefs), undefined);
  assert.equal(getScopedApiKey({ ...prefs, provider: "openai" }), "sk-openai-secret");
  assert.equal(getScopedApiKey({ ...prefs, provider: "gemini" }), "AIza-secret");
});

test("validateCustomBaseUrl enforces https for non-loopback hosts", () => {
  assert.equal(validateCustomBaseUrl("http://localhost:11434/v1/"), "http://localhost:11434/v1");
  assert.equal(validateCustomBaseUrl("http://127.0.0.1:8080/v1"), "http://127.0.0.1:8080/v1");
  assert.equal(validateCustomBaseUrl("https://api.groq.com/openai/v1/"), "https://api.groq.com/openai/v1");
  assert.throws(() => validateCustomBaseUrl("http://192.168.1.50:11434/v1"), /https:\/\//i);
  assert.throws(() => validateCustomBaseUrl("http://api.example.com/v1"), /https:\/\//i);
});

test("buildOpenAICompatibleBody sets reasoning_effort=none for GPT-6 and omits temperature for GPT-5", () => {
  const opts = { includeJsonFormat: true, includeTemperature: true, includeReasoningNone: true };

  const lunaBody = buildOpenAICompatibleBody("gpt-6-luna", "sys", "usr", opts);
  assert.equal(lunaBody.reasoning_effort, "none");
  assert.equal(lunaBody.temperature, 0);
  assert.deepEqual(lunaBody.response_format, { type: "json_object" });

  const gpt5Body = buildOpenAICompatibleBody("gpt-5-mini", "sys", "usr", opts);
  assert.equal(gpt5Body.reasoning_effort, undefined);
  assert.equal(gpt5Body.temperature, undefined);

  const gpt4oBody = buildOpenAICompatibleBody("gpt-4o-mini", "sys", "usr", opts);
  assert.equal(gpt4oBody.reasoning_effort, undefined);
  assert.equal(gpt4oBody.temperature, 0);
});

test("resolveCalendarSelection flags ambiguous names and resolves Title (Source) cleanly", () => {
  const calendars = [
    { id: "1", title: "Calendar", source: "iCloud", color: "#007AFF", isDefault: true },
    { id: "2", title: "Calendar", source: "Google", color: "#4285F4", isDefault: false },
    { id: "3", title: "Work", source: "Google", color: "#0F9D58", isDefault: false },
  ];

  const ambiguous = resolveCalendarSelection(calendars, null, "Calendar");
  assert.equal(ambiguous.calendarId, undefined);
  assert.equal(ambiguous.ambiguousMatches?.length, 2);

  const disambiguated = resolveCalendarSelection(calendars, null, "Calendar (Google)");
  assert.equal(disambiguated.calendarId, "2");

  const exactWork = resolveCalendarSelection(calendars, "Work", "Calendar (Google)");
  assert.equal(exactWork.calendarId, "3");
});

test("normalizeParsedEvent preserves valid sourceTimezone and deduped alternateDates", () => {
  const parsed = normalizeParsedEvent(
    {
      title: "Investor Call",
      startDate: "2026-12-15T01:00:00+08:00",
      endDate: "2026-12-15T01:30:00+08:00",
      isAllDay: false,
      sourceTimezone: "PST",
      sourceTimeSummary: "Mon, Dec 14 · 9:00 AM PST",
      alternateDates: ["2026-12-15", "2026-12-22", "2027-02-30", "2026-12-08"],
    },
    60,
    null,
  );
  assert.equal(parsed.sourceTimezone, "PST");
  assert.equal(parsed.sourceTimeSummary, "Mon, Dec 14 · 9:00 AM PST");
  assert.deepEqual(parsed.alternateDates, ["2026-12-22", "2026-12-08"]);
});

test("detectConflicts finds timed overlaps and computes next free slot", () => {
  const start = new Date(2026, 11, 11, 15, 0, 0);
  const end = new Date(2026, 11, 11, 16, 0, 0);
  const existing = [
    {
      id: "e1",
      title: "1:1 with Alex",
      startDate: new Date(2026, 11, 11, 14, 30, 0).toISOString(),
      endDate: new Date(2026, 11, 11, 15, 30, 0).toISOString(),
      isAllDay: false,
      calendarTitle: "Work",
      calendarColor: "#3B82F6",
    },
  ];
  const res = detectConflicts(start, end, false, existing);
  assert.equal(res.overlappingTimed.length, 1);
  assert.equal(res.overlappingTimed[0].overlapMinutes, 30);
  assert.ok(res.nextFreeStart);
  assert.equal(res.nextFreeStart.getHours(), 15);
  assert.equal(res.nextFreeStart.getMinutes(), 30);
});

test("renderEventVisualization routes across all modes and escapes XML safely", () => {
  const now = new Date(2026, 11, 10, 11, 57, 0);

  const sameDay = renderEventVisualization({
    title: "Call <Mom> & Dad",
    startDate: new Date(2026, 11, 10, 14, 0, 0),
    endDate: new Date(2026, 11, 10, 14, 30, 0),
    isAllDay: false,
    existingEvents: [],
    appearance: "dark",
    now,
  });
  assert.equal(sameDay.kind, "same-day");
  assert.ok(sameDay.dataUri.startsWith("data:image/svg+xml;base64,"));
  assert.ok(sameDay.svg.includes("&lt;Mom&gt; &amp; Dad"));
  assert.ok(!sameDay.svg.includes("NaN"));
  assert.ok(!sameDay.svg.includes('rect x="0.5" y="0.5"'));

  const dayBeforeToday = renderEventVisualization({
    title: "Retro",
    startDate: new Date(2026, 11, 9, 14, 0, 0),
    endDate: new Date(2026, 11, 9, 15, 0, 0),
    isAllDay: false,
    existingEvents: [],
    appearance: "dark",
    now,
  });
  assert.equal(dayBeforeToday.kind, "week-timed");

  const weekTimed = renderEventVisualization({
    title: "Coffee",
    startDate: new Date(2026, 11, 11, 14, 30, 0),
    endDate: new Date(2026, 11, 11, 15, 15, 0),
    isAllDay: false,
    existingEvents: [],
    appearance: "light",
    now,
  });
  assert.equal(weekTimed.kind, "week-timed");

  const weekAllDay = renderEventVisualization({
    title: "Review",
    startDate: new Date(2026, 11, 13, 0, 0, 0),
    endDate: new Date(2026, 11, 13, 0, 0, 0),
    isAllDay: true,
    existingEvents: [],
    appearance: "dark",
    now,
  });
  assert.equal(weekAllDay.kind, "week-allday");

  const month = renderEventVisualization({
    title: "Dentist",
    startDate: new Date(2027, 0, 14, 10, 0, 0),
    endDate: new Date(2027, 0, 14, 11, 0, 0),
    isAllDay: false,
    existingEvents: [],
    appearance: "dark",
    now,
  });
  assert.equal(month.kind, "month");

  const multiDay = renderEventVisualization({
    title: "Tokyo Trip",
    startDate: new Date(2027, 0, 18, 0, 0, 0),
    endDate: new Date(2027, 0, 23, 0, 0, 0),
    isAllDay: true,
    existingEvents: [],
    appearance: "dark",
    now,
  });
  assert.equal(multiDay.kind, "multi-day");

  const crossMonth = renderEventVisualization({
    title: "Holiday",
    startDate: new Date(2026, 11, 29, 0, 0, 0),
    endDate: new Date(2027, 0, 4, 0, 0, 0),
    isAllDay: true,
    existingEvents: [],
    appearance: "dark",
    now,
  });
  assert.equal(crossMonth.kind, "cross-month");

  const far = renderEventVisualization({
    title: "Passport",
    startDate: new Date(2027, 7, 12, 0, 0, 0),
    endDate: new Date(2027, 7, 12, 0, 0, 0),
    isAllDay: true,
    existingEvents: [],
    appearance: "dark",
    now,
  });
  assert.equal(far.kind, "far");

  const overnight = renderEventVisualization({
    title: "Red-Eye",
    startDate: new Date(2026, 11, 11, 22, 30, 0),
    endDate: new Date(2026, 11, 12, 6, 15, 0),
    isAllDay: false,
    existingEvents: [],
    appearance: "dark",
    now,
  });
  assert.equal(overnight.kind, "overnight");

  const tz = renderEventVisualization({
    title: "Investor Call",
    startDate: new Date(2026, 11, 15, 1, 0, 0),
    endDate: new Date(2026, 11, 15, 1, 30, 0),
    isAllDay: false,
    sourceTimezone: "PST",
    sourceTimeSummary: "Mon, Dec 14 · 9:00 AM PST",
    existingEvents: [],
    appearance: "dark",
    now,
  });
  assert.equal(tz.kind, "timezone");

  const ambig = renderEventVisualization({
    title: "Dinner",
    startDate: new Date(2026, 11, 18, 19, 0, 0),
    endDate: new Date(2026, 11, 18, 20, 0, 0),
    isAllDay: false,
    alternateDates: ["2026-12-11", "2026-12-25"],
    existingEvents: [],
    appearance: "dark",
    now,
  });
  assert.equal(ambig.kind, "ambiguous");
});

test("computeStableTimeAxis keeps axis stationary on nudges and pans only past bounds", () => {
  const s1 = new Date(2026, 11, 11, 19, 0, 0);
  const e1 = new Date(2026, 11, 11, 20, 0, 0);
  const initial = computeStableTimeAxis(s1, e1, null, 8);
  assert.equal(initial.endHour - initial.startHour, 8);
  assert.ok(initial.startHour <= 19 && initial.endHour >= 20);

  // Moving ±30m / ±2h inside the window keeps the EXACT same axis reference
  const s2 = new Date(2026, 11, 11, 17, 30, 0);
  const e2 = new Date(2026, 11, 11, 18, 30, 0);
  const afterUp = computeStableTimeAxis(s2, e2, initial, 8);
  assert.strictEqual(afterUp, initial);

  const s3 = new Date(2026, 11, 11, 20, 30, 0);
  const e3 = new Date(2026, 11, 11, 21, 30, 0);
  const afterDown = computeStableTimeAxis(s3, e3, initial, 8);
  assert.strictEqual(afterDown, initial);

  // Pushing above startHour pans up cleanly
  const sOut = new Date(2026, 11, 11, initial.startHour - 1, 0, 0);
  const eOut = new Date(2026, 11, 11, initial.startHour, 0, 0);
  const panned = computeStableTimeAxis(sOut, eOut, initial, 8);
  assert.ok(panned.startHour < initial.startHour);
  assert.ok(panned.startHour <= sOut.getHours() && panned.endHour >= eOut.getHours());
});
