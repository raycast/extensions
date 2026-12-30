const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { ALL_COMMANDS } = require("../src/lib/commands.ts");
const { humanizeCommand, relativeTimeCommand } = require("../src/lib/registry/convert.ts");
const { formatBytes, formatDuration, humanizeText } = require("../src/lib/transforms/humanize.ts");
const { convertRelativeTime } = require("../src/lib/transforms/relativeTime.ts");
const { DEFAULT_SETTINGS } = require("../src/lib/types.ts");
const { MAX_RECENT_COMMANDS, computeFrecencyScore, rankRecentCommands } = require("../src/lib/usage.ts");

describe("usage frecency ranking", () => {
  it("ranks recently and frequently used commands first and respects limit", () => {
    const now = 1_700_000_000_000;
    const cmds = ALL_COMMANDS.slice(0, 15);
    const usage = {
      [cmds[0].id]: { count: 1, lastUsedAt: now - 10 * 24 * 3_600_000 }, // old, rare
      [cmds[1].id]: { count: 10, lastUsedAt: now - 2 * 3_600_000 }, // high freq, 2h ago
      [cmds[2].id]: { count: 1, lastUsedAt: now - 60_000 }, // very recent (1m ago)
      [cmds[3].id]: { count: 0, lastUsedAt: now }, // zero count ignored
    };

    const ranked = rankRecentCommands(cmds, usage, MAX_RECENT_COMMANDS, now);
    assert.deepEqual(
      ranked.map((c) => c.id),
      [cmds[1].id, cmds[2].id, cmds[0].id],
    );
    assert.ok(computeFrecencyScore(usage[cmds[1].id], now) > computeFrecencyScore(usage[cmds[0].id], now));

    // Limit cap
    const capped = rankRecentCommands(cmds, usage, 2, now);
    assert.equal(capped.length, 2);

    // Empty usage
    assert.deepEqual(rankRecentCommands(cmds, {}, MAX_RECENT_COMMANDS, now), []);

    // Tie-break by lastUsedAt descending
    const tied = rankRecentCommands(
      cmds,
      {
        [cmds[4].id]: { count: 2, lastUsedAt: now - 5 * 3_600_000 },
        [cmds[5].id]: { count: 2, lastUsedAt: now - 2 * 3_600_000 },
      },
      10,
      now,
    );
    assert.deepEqual(
      tied.map((c) => c.id),
      [cmds[5].id, cmds[4].id],
    );
  });
});

describe("humanize", () => {
  it("formats binary and decimal byte sizes accurately", () => {
    assert.equal(formatBytes(0, true), "0 B");
    assert.equal(formatBytes(2048, true), "2 KiB");
    assert.equal(humanizeText("183174713 bytes", "bytesBinary", 2).output, "174.69 MiB");
    assert.equal(humanizeText("183174713 bytes", "bytesDecimal", 2).output, "183.17 MB");
    assert.equal(humanizeText("183,174,713 B", "bytesBinary", 2).output, "174.69 MiB");
    assert.equal(humanizeText("1.5 GiB", "bytesDecimal", 2).output, "1.61 GB");
    assert.equal(humanizeText("-512 bytes", "bytesBinary", 2).output, "-512 B");
    assert.equal(humanizeText("1024", "bytesBinary", 2).output, "1 KiB");
    assert.equal(humanizeText("1024", "bytesDecimal", 3).output, "1.024 KB");
    assert.equal(
      humanizeText("1024", "bytesCompare", 2).output,
      "1 KiB (binary) / 1.024 kB (decimal)",
    );
  });

  it("formats long and compact durations accurately", () => {
    assert.equal(formatDuration(0, false), "0 milliseconds");
    assert.equal(formatDuration(0, true), "0ms");
    assert.equal(humanizeText("188700000ms", "duration").output, "2 days 4 hours 25 minutes");
    assert.equal(humanizeText("188700000ms", "durationShort").output, "2d 4h 25m");
    assert.equal(humanizeText("188700000", "duration").output, "2 days 4 hours 25 minutes");
    assert.equal(humanizeText("3661 sec", "duration").output, "1 hour 1 minute 1 second");
    assert.equal(humanizeText("1h 30m 15s", "durationShort").output, "1h 30m 15s");
    assert.equal(humanizeText("-90m", "duration").output, "-1 hour 30 minutes");
  });

  it("formats compact/long numbers, ordinals, words, and lists", () => {
    assert.equal(humanizeText("1234567", "numberShort", 2).output, "1.23M");
    assert.equal(humanizeText("1500", "numberShort", 2).output, "1.5K");
    assert.equal(humanizeText("1234567", "numberLong", 2).output, "1.23 million");
    assert.equal(humanizeText("2500000000", "numberLong", 2).output, "2.5 billion");

    assert.equal(humanizeText("1\n2\n3\n11\n12\n13\n21\n-3", "ordinal").output, "1st\n2nd\n3rd\n11th\n12th\n13th\n21st\n-3rd");
    assert.equal(humanizeText("rank 1 and 22", "ordinal").output, "rank 1st and 22nd");

    assert.equal(humanizeText("0", "numberWords").output, "zero");
    assert.equal(humanizeText("42", "numberWords").output, "forty-two");
    assert.equal(humanizeText("1234", "numberWords").output, "one thousand two hundred thirty-four");
    assert.equal(humanizeText("-19", "numberWords").output, "minus nineteen");

    assert.equal(humanizeText("apples\nbananas\ncherries", "list").output, "apples, bananas, and cherries");
    assert.equal(humanizeText("apples, bananas", "list").output, "apples and bananas");
    assert.equal(humanizeText("solo", "list").output, "solo");
  });

  it("auto-detects mixed lines and warns on unparseable input", () => {
    const res = humanizeText("183174713 bytes\n188700000ms\n1234567\n42\nnot-a-value", "auto", 2);
    assert.equal(res.output, "174.69 MiB\n2 days 4 hours 25 minutes\n1.23M\nforty-two\nnot-a-value");
    assert.match(res.warning ?? "", /1 line could not be parsed/i);
    assert.equal(humanizeText("", "auto").output, "");

    const cmdRes = humanizeCommand.execute({
      input: "188700000ms",
      clipboard: "",
      params: { mode: "duration", decimals: "2" },
      settings: DEFAULT_SETTINGS,
    });
    assert.equal(cmdRes.output, "2 days 4 hours 25 minutes");
  });
});

describe("relativeTime", () => {
  const now = new Date(2026, 11, 27, 23, 54, 0); // Dec 27, 2026 11:54 PM local

  it("converts relative expressions to absolute times/dates", () => {
    assert.equal(
      convertRelativeTime("1 hour ago", {
        direction: "toAbsolute",
        format: "smart",
        style: "descriptive",
        settings: DEFAULT_SETTINGS,
        now,
      }).output,
      "10:54 PM",
    );
    assert.equal(
      convertRelativeTime("2 hours 30 minutes ago", {
        direction: "toAbsolute",
        format: "time",
        style: "descriptive",
        settings: DEFAULT_SETTINGS,
        now,
      }).output,
      "9:24 PM",
    );
    assert.equal(
      convertRelativeTime("yesterday", {
        direction: "toAbsolute",
        format: "date",
        style: "descriptive",
        settings: DEFAULT_SETTINGS,
        now,
      }).output,
      "Dec 26, 2026",
    );
    assert.equal(
      convertRelativeTime("in 3 days", {
        direction: "toAbsolute",
        format: "date",
        style: "descriptive",
        settings: DEFAULT_SETTINGS,
        now,
      }).output,
      "Dec 30, 2026",
    );
    assert.equal(
      convertRelativeTime("tomorrow", {
        direction: "toAbsolute",
        format: "datetime",
        style: "descriptive",
        settings: DEFAULT_SETTINGS,
        now,
      }).output,
      "2026-12-28 00:00:00",
    );
    const expectedIso = new Date(now.getTime() - 3_600_000).toISOString();
    assert.equal(
      convertRelativeTime("1 hour ago", {
        direction: "toAbsolute",
        format: "iso",
        style: "descriptive",
        settings: DEFAULT_SETTINGS,
        now,
      }).output,
      expectedIso,
    );
    assert.equal(
      convertRelativeTime("1 hour ago", {
        direction: "toAbsolute",
        format: "unixSeconds",
        style: "descriptive",
        settings: DEFAULT_SETTINGS,
        now,
      }).output,
      String(Math.floor((now.getTime() - 3_600_000) / 1000)),
    );
  });

  it("converts absolute dates/times to relative deltas", () => {
    // Mar 31 rolls forward to 2027-03-31 -> 94 days later from Dec 27, 2026
    assert.equal(
      convertRelativeTime("Mar 31", {
        direction: "toRelative",
        format: "smart",
        style: "descriptive",
        settings: DEFAULT_SETTINGS,
        now,
      }).output,
      "94 days later",
    );
    assert.equal(
      convertRelativeTime("Mar 31", {
        direction: "toRelative",
        format: "smart",
        style: "natural",
        settings: DEFAULT_SETTINGS,
        now,
      }).output,
      "in 94 days",
    );
    assert.equal(
      convertRelativeTime("Mar 31", {
        direction: "toRelative",
        format: "smart",
        style: "detailed",
        settings: DEFAULT_SETTINGS,
        now,
      }).output,
      "3 months 4 days later",
    );
    assert.equal(
      convertRelativeTime("2026-12-26", {
        direction: "toRelative",
        format: "smart",
        style: "natural",
        settings: DEFAULT_SETTINGS,
        now,
      }).output,
      "yesterday",
    );
    assert.equal(
      convertRelativeTime("2026-12-28", {
        direction: "toRelative",
        format: "smart",
        style: "natural",
        settings: DEFAULT_SETTINGS,
        now,
      }).output,
      "tomorrow",
    );
    assert.equal(
      convertRelativeTime("10:54 PM", {
        direction: "toRelative",
        format: "smart",
        style: "descriptive",
        settings: DEFAULT_SETTINGS,
        now,
      }).output,
      "1 hour ago",
    );
    assert.equal(
      convertRelativeTime("2026-12-25", {
        direction: "toRelative",
        format: "smart",
        style: "descriptive",
        settings: DEFAULT_SETTINGS,
        now,
      }).output,
      "2 days ago",
    );
  });

  it("auto-detects mixed lines, warns on invalid input, and executes via command", () => {
    const res = convertRelativeTime("1 hour ago\nMar 31\ngarbage", {
      direction: "auto",
      format: "smart",
      style: "descriptive",
      settings: DEFAULT_SETTINGS,
      now,
    });
    assert.equal(res.output, "10:54 PM\n94 days later\ngarbage");
    assert.match(res.warning ?? "", /1 line could not be parsed/i);
    assert.equal(
      convertRelativeTime("", {
        direction: "auto",
        format: "smart",
        style: "descriptive",
        settings: DEFAULT_SETTINGS,
        now,
      }).output,
      "",
    );
    assert.equal(relativeTimeCommand.id, "textPowerTools.relativeTime");
    assert.equal(relativeTimeCommand.cliName, "cmd-relative-time");
  });

  it("supports referenceDate parameter for deterministic calculations", () => {
    const res = relativeTimeCommand.execute({
      input: "3 days ago",
      clipboard: "",
      params: { direction: "toAbsolute", format: "datetime", referenceDate: "2025-01-10" },
      settings: DEFAULT_SETTINGS,
    });
    assert.equal(res.output, "2025-01-07 00:00:00");

    const smart = relativeTimeCommand.execute({
      input: "3 days ago",
      clipboard: "",
      params: { direction: "toAbsolute", format: "date", referenceDate: "2025-01-10" },
      settings: DEFAULT_SETTINGS,
    });
    assert.equal(smart.output, "Jan 7, 2025");

    assert.throws(() =>
      relativeTimeCommand.execute({
        input: "3 days ago",
        clipboard: "",
        params: { direction: "toAbsolute", referenceDate: "not-a-date" },
        settings: DEFAULT_SETTINGS,
      }),
    );
    assert.equal(relativeTimeCommand.parameters.find((p) => p.name === "referenceDate").inline, false);
  });
});
