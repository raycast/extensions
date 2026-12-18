import assert from "node:assert/strict";
import test from "node:test";

import { generateAsciiBar } from "./detail-format.ts";
import {
  buildUsageCard,
  escapeXml,
  getCardHeight,
  quotaColor,
  renderUsageCardSvg,
  type MetadataEntry,
  type UsageCard,
  setupNoticeText,
} from "./usage-card.ts";

const label = (title: string, text: string): MetadataEntry => ({ kind: "label", title, text });
const separator: MetadataEntry = { kind: "separator" };

test("buildUsageCard shows one identity and the plan without an organization", () => {
  const card = buildUsageCard(
    [label("Account", "me@example.com"), label("Organization", "Acme"), label("Plan", "Max"), separator],
    "remaining",
  );
  assert.equal(card.account, "me@example.com");
  assert.equal(card.badge, "Max");
  assert.deepEqual(card.sections, []);
});

test("an email takes priority over a username without leaking extra identity rows", () => {
  const email = label("Email", "alex+work@example.org");
  const username = label("Username", "alex-dev");
  for (const entries of [
    [email, username],
    [username, email],
    [label("Account", "alex+work@example.org · Personal")],
  ]) {
    const card = buildUsageCard(entries, "remaining");
    assert.equal(card.account, "alex+work@example.org");
    assert.deepEqual(card.sections, []);
  }
  assert.equal(buildUsageCard([username], "remaining").account, "alex-dev");
});

test("missing identities do not show an organization, placeholder or full name", () => {
  const card = buildUsageCard(
    [
      label("Account", "Alex Example"),
      label("Email", "Unknown"),
      label("Organization", "Acme"),
      label("Weekly", "▰ 92%"),
    ],
    "remaining",
  );
  assert.equal(card.account, undefined);
  assert.deepEqual(
    card.sections.flat().map((row) => row.label),
    ["Weekly"],
  );
});

test("buildUsageCard turns ASCII bars into bars and folds the reset row into them", () => {
  const card = buildUsageCard(
    [label("5h Limit", `${generateAsciiBar(98)} 98% remaining`), label("Resets In", "4h 38m")],
    "remaining",
  );
  assert.deepEqual(card.sections, [
    [{ label: "5h Limit", value: "98%", bar: { fill: 98, remaining: 98 }, meta: "4h 38m" }],
  ]);
});

test("buildUsageCard colors by remaining quota in used mode", () => {
  const card = buildUsageCard([label("Weekly", `${generateAsciiBar(90)} 90% used`)], "used");
  assert.deepEqual(card.sections[0][0].bar, { fill: 90, remaining: 10 });
  assert.equal(card.sections[0][0].value, "90%");
});

test("buildUsageCard drops unknown resets, trims mode words and names bare Remaining bars", () => {
  const card = buildUsageCard(
    [
      label("  Weekly Limit Remaining", `${generateAsciiBar(100, 10)} 100% remaining`),
      label("  Resets In", "unknown"),
      separator,
      label("Secondary Model", "Gemini Flash"),
      label("Remaining", `${generateAsciiBar(80)} 80% remaining`),
    ],
    "remaining",
  );
  assert.deepEqual(card.sections, [
    [{ label: "Weekly Limit", value: "100%", bar: { fill: 100, remaining: 100 } }],
    [{ label: "Gemini Flash", value: "80%", bar: { fill: 80, remaining: 80 } }],
  ]);
});

test("buildUsageCard keeps non-quota rows as label/value pairs", () => {
  const card = buildUsageCard([label("Extra Usage", "USD 4.20 / USD 50.00")], "remaining");
  assert.deepEqual(card.sections, [[{ label: "Extra Usage", value: "USD 4.20 / USD 50.00" }]]);
});

test("renderUsageCardSvg escapes text and sizes the image to its rows", () => {
  const card = buildUsageCard(
    [label("Account", "a&b@example.com"), label("5h", `${generateAsciiBar(50)} 50% remaining`)],
    "remaining",
    { title: "<Claude>" },
  );
  const { svg, height } = renderUsageCardSvg(card, { appearance: "dark" });
  assert.equal(height, getCardHeight(card));
  assert.match(svg, /a&amp;b@example\.com/);
  assert.match(svg, /&lt;Claude&gt;/);
  assert.doesNotMatch(svg, /<Claude>/);
});

test("escapeXml escapes every XML special character", () => {
  assert.equal(escapeXml(`<a href="x">'&'</a>`), "&lt;a href=&quot;x&quot;&gt;&apos;&amp;&apos;&lt;/a&gt;");
});

test("quota columns align across providers with and without reset times", () => {
  function positions(name: string, reset: string) {
    const card = buildUsageCard([label(name, "▰ 94%"), label("Resets In", reset)], "remaining");
    const { svg } = renderUsageCardSvg(card, { appearance: "dark" });
    assert.ok(svg.includes(`>${name}</text>`));
    const track = svg.match(/<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)" height="6"/);
    assert.ok(track);
    return track.slice(1);
  }
  assert.deepEqual(positions("Session", "4h 10m"), positions("Gemini Weekly", "unknown"));
});

test("the account sits beneath the provider, sharing its line with the plan, above the metrics", () => {
  const card = { title: "Antigravity", badge: "Google AI Pro", sections: [[{ label: "Credits", value: "$23" }]] };
  const account = "alexander.long.account.name@example.com";
  const result = renderUsageCardSvg({ ...card, account }, { appearance: "light" });
  // Every account takes its own line, so short and long accounts give the same height.
  assert.equal(result.height, getCardHeight({ ...card, account: "a@b.io" }));
  const x = (value: string) => result.svg.match(new RegExp(`<text x="([\\d.]+)"[^>]*>${value}</text>`))?.[1];
  assert.equal(x(account), x("Antigravity"));
  // The header sits nearly flush with the box; rows keep their inner padding.
  assert.ok(Number(x(account)) < Number(x("Credits")));
  assert.ok(result.svg.includes(account));
  assert.ok(result.svg.includes(card.badge));
  assert.doesNotMatch(result.svg, /<image\b|data:image/);
  const frameTop = Number(result.svg.match(/<rect x="0\.5" y="([\d.]+)"/)?.[1]);
  const baseline = (value: string) =>
    Number([...result.svg.matchAll(/<text [^>]*y="([\d.]+)"[^>]*>([^<]+)<\/text>/g)].find((m) => m[2] === value)?.[1]);
  assert.ok(baseline("Antigravity") < baseline(account));
  // Same line: the pill's text sits within a pixel of the account's baseline.
  assert.ok(Math.abs(baseline(card.badge) - baseline(account)) <= 1);
  assert.ok(baseline(account) < frameTop);
  assert.ok(frameTop < baseline("Credits"));
});

test("adjacent token totals share a row and keep the chosen order", () => {
  const entries = [label("Yesterday", "20M tokens"), label("Today", "3M tokens"), label("Last 30 Days", "1B tokens")];
  const { svg } = renderUsageCardSvg(buildUsageCard(entries, "remaining"), { appearance: "dark" });
  const values = [...svg.matchAll(/<text [^>]*y="(\d+)"[^>]*>([^<]*)<tspan[^>]*> tokens<\/tspan><\/text>/g)];
  assert.deepEqual(
    values.map((m) => m[2]),
    ["20M", "3M", "1B"],
  );
  assert.equal(new Set(values.map((m) => m[1])).size, 1);
  const split = renderUsageCardSvg(buildUsageCard([entries[0], label("Session", "▰ 50%"), entries[1]], "remaining"), {
    appearance: "dark",
  });
  assert.match(split.svg, /20M tokens.*Session.*3M tokens/s);
  assert.doesNotMatch(split.svg, /Last 30 Days/);
});

test("the reset column fits long countdowns, uses a dash for missing times and needs no clock icons", () => {
  for (const appearance of ["dark", "light"] as const) {
    const card = buildUsageCard(
      [
        label("Session", "▰ 80%"),
        label("Resets In", "4h 12m"),
        label("Weekly", "▰ 20%"),
        label("Resets In", "unknown"),
        label("Monthly", "▰ 42%"),
        label("Resets In", "29d 23h 59m"),
      ],
      "remaining",
    );
    const { svg } = renderUsageCardSvg(card, { appearance });
    assert.doesNotMatch(svg, /<circle /);
    assert.match(svg, />—<\/text>/);
    assert.doesNotMatch(svg, />(Quota|Remaining|Used)<\/text>/);
    assert.match(svg, />Quota remaining<\/text>.*>Resets in<\/text>/s);
    assert.match(svg, /<g transform="translate\(0 0\)">/);
    assert.match(svg, />4h 12m<\/text>/);
    assert.match(svg, />29d 23h 59m<\/text>/);
    assert.doesNotMatch(svg, /unknown/);
  }
});

test("quota warnings use remaining capacity in both appearances", () => {
  for (const appearance of ["dark", "light"] as const) {
    const color = (remaining: number) => quotaColor(remaining, appearance);
    assert.equal(color(100), color(51));
    assert.notEqual(color(51), color(50));
    assert.equal(color(50), color(21));
    assert.notEqual(color(21), color(20));
    assert.equal(color(20), color(0));
    const { svg } = renderUsageCardSvg(buildUsageCard([label("Weekly", "▰ 87% used")], "used"), { appearance });
    assert.ok(svg.includes(`fill="${color(13)}">87%</text>`));
  }
});

test("All models aligns separate agent cards with titles above the metrics and no logos", () => {
  const first = buildUsageCard([label("Session", "▰ 85%"), label("Resets In", "15m")], "remaining", {
    title: "Claude Code",
  });
  const second = buildUsageCard([label("Longer model window", "▰ 17%")], "remaining", { title: "Codex" });
  const { svg, height } = renderUsageCardSvg([first, second], { appearance: "dark" });
  assert.equal(svg.match(/<svg /g)?.length, 1);
  assert.doesNotMatch(svg, />(Quota|Remaining|Used)<\/text>/);
  assert.doesNotMatch(svg, /<image\b|data:image/);
  assert.equal(svg.match(/rx="8"/g)?.length, 2);
  assert.match(svg, /Claude Code.*rx="8".*Session.*Codex.*rx="8".*Longer model window/s);
  const positions = [...svg.matchAll(/<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)" height="6" [^>]+fill-opacity=/g)];
  assert.equal(positions.length, 2);
  assert.deepEqual(positions[0].slice(1), positions[1].slice(1));
  // Agents stand 20px apart.
  assert.equal(height, getCardHeight(first) + 28 + getCardHeight(second));
});

test("All models groups accounts with their own external headers and skips empty metric boxes", () => {
  const work = {
    agentId: "codex",
    title: "Codex",
    account: "work@example.org",
    badge: "Team",
    sections: [[{ label: "Session", value: "85%" }]],
  } satisfies UsageCard;
  const other = { agentId: "cursor", title: "Cursor", badge: "Setup required", sections: [] } satisfies UsageCard;
  const personal = { ...work, account: "personal@example.org", badge: "Pro" };
  for (const appearance of ["dark", "light"] as const) {
    const { svg, height } = renderUsageCardSvg([work, other, personal], { appearance });
    assert.match(svg, /work@example.org.*Team.*rx="8".*Session.*personal@example.org.*Pro.*rx="8".*Session.*Cursor/s);
    assert.equal(svg.match(/rx="8"/g)?.length, 2);
    const firstHeight = getCardHeight(work) + getCardHeight(personal);
    assert.doesNotMatch(renderUsageCardSvg(other, { appearance }).svg, /rx="8"/);
    // Accounts of one agent sit 16px apart; the next agent 20px below.
    assert.equal(height, firstHeight + 24 + 28 + getCardHeight(other));
  }
});

test("the grid keeps used percentages and countdowns after a status-only provider", () => {
  const status = { title: "Cursor", badge: "Setup required", sections: [] };
  const credits = buildUsageCard([label("Credits", "$23")], "used", { title: "OpenRouter" });
  const { svg } = renderUsageCardSvg([status, credits], { appearance: "light" });
  assert.doesNotMatch(svg, />Quota<|>Used<|>Resets in</);
  const used = buildUsageCard([label("Rolling Limit", "▰ 91% used"), label("Rolling Limit Resets", "1h 42m")], "used");
  const result = renderUsageCardSvg([status, credits, used], { appearance: "light" });
  assert.match(result.svg, /Setup required.*Credits.*Rolling.*91%.*1h 42m/s);
  assert.doesNotMatch(result.svg, />(Quota|Remaining|Used)<\/text>|Rolling Limit Resets/);
  assert.match(result.svg, />Quota used<\/text>/);
});

test("only the expiring reset notice gets warning color, with the original quota palette", () => {
  for (const appearance of ["light", "dark"] as const) {
    const palette = appearance === "dark" ? ["#9098F8", "#EDB665", "#FA858A"] : ["#626BD4", "#985600", "#BB343F"];
    assert.deepEqual(
      [80, 42, 15].map((n) => quotaColor(n, appearance)),
      palette,
    );
    for (const tone of ["critical", "warning"] as const) {
      const card = buildUsageCard(
        [{ kind: "label", title: "Limit Resets", text: "4 available", tone }, label("Limit Resets Expires", "1d 14h")],
        "remaining",
      );
      assert.deepEqual(card.sections, [[{ label: "Limit Resets", value: "4 available", tone, meta: "1d 14h" }]]);
      const { svg } = renderUsageCardSvg(card, { appearance });
      // The count reads like a percentage; the expiry countdown carries the tone colour.
      assert.match(svg, />Limit resets<\/text>.*>Expires in<\/text>.*>Remaining<\/text>/s);
      assert.match(svg, /<text [^>]*text-anchor="end" fill="#[0-9A-F]+">4<\/text>/);
      assert.doesNotMatch(svg, /font-weight="600"[^>]*>4</);
      assert.match(svg, new RegExp(`fill="${palette[tone === "critical" ? 2 : 1]}">1d 14h</text>`));
    }
  }
});

test("without a title the account shares the first line with the plan", () => {
  const card = { account: "dev@example.com", badge: "Max", sections: [[{ label: "Credits", value: "$23" }]] };
  const { svg } = renderUsageCardSvg(card, { appearance: "dark" });
  const baseline = (value: string) => svg.match(new RegExp(`<text [^>]*y="([\\d.]+)"[^>]*>${value}</text>`))?.[1];
  // Same line: the pill text sits within a pixel of the account's baseline.
  assert.ok(Math.abs(Number(baseline("dev@example.com")) - Number(baseline("Max"))) <= 1);
  assert.equal(getCardHeight(card), getCardHeight({ ...card, account: undefined }));
  assert.ok(getCardHeight({ ...card, title: "Claude Code" }) > getCardHeight(card));
});

test("the plan pill centres on the account line, the box starts 12px below it, and the pill never clips", () => {
  const sections = [[{ label: "Credits", value: "$23" }]];
  const pill = (svg: string) => svg.match(/<rect x="[\d.]+" y="(-?[\d.]+)" width="[\d.]+" height="([\d.]+)" rx/);
  const frameTop = (svg: string) => Number(svg.match(/<rect x="0\.5" y="([\d.]+)"/)?.[1]) - 0.5;
  const full = renderUsageCardSvg(
    { title: "Codex", account: "a@b.io", badge: "Pro", sections },
    { appearance: "dark" },
  );
  const accountBaseline = Number(full.svg.match(/<text [^>]*y="(\d+)"[^>]*>a@b\.io<\/text>/)?.[1]);
  const [, y, h] = pill(full.svg)!;
  assert.equal(frameTop(full.svg) - accountBaseline, 12);
  // 12px Geist: caps rise ~8.5px and lowercase ~6.4px, so the line's middle is ~3.75px above the baseline.
  assert.equal(Number(y) + Number(h) / 2, accountBaseline - 3.5);
  for (const card of [
    { title: "Ollama", badge: "Pro", sections },
    { account: "a@b.io", badge: "Pro", sections },
  ]) {
    const { svg } = renderUsageCardSvg(card, { appearance: "light" });
    const [, top, height] = pill(svg)!;
    assert.ok(Number(top) >= 0);
    assert.ok(frameTop(svg) - (Number(top) + Number(height)) >= 4);
  }
});

test("setup text drops the 'not configured' opener, marks commands and drops unverified shortcuts", () => {
  assert.equal(
    setupNoticeText("Claude CLI not configured. Run 'claude' to authenticate."),
    "Run `claude` to authenticate.",
  );
  assert.equal(
    setupNoticeText(
      "Devin sign-in not found. Run `devin auth login`, or paste your Devin token in extension settings (Cmd+,).",
    ),
    "Run `devin auth login`, or paste your Devin token in Preferences.",
  );
  assert.equal(setupNoticeText("Start Ollama locally."), "Start Ollama locally.");
});

test("a not-connected card shows wrapped setup text with commands in monospace, and no metrics", () => {
  const message = "Run `muse login`, or paste a dca: token in Preferences (⌘,). ".repeat(3).trim();
  const card = {
    title: "Muse Code",
    account: "Not connected",
    sections: [],
    notice: { message, hint: "After signing in, press ⌘R to refresh." },
  };
  const { svg, height } = renderUsageCardSvg(card, { appearance: "dark" });
  assert.match(svg, />Not connected</);
  assert.equal((svg.match(/<tspan font-family="[^"]*Mono[^"]*"[^>]*>muse login<\/tspan>/g) ?? []).length, 3);
  assert.ok((svg.match(/xml:space="preserve"/g) ?? []).length > 1, "long setup text wraps onto several lines");
  assert.match(svg, />After signing in, press ⌘R to refresh.</);
  assert.doesNotMatch(svg, /rx="3"/);
  const shorter = renderUsageCardSvg({ ...card, notice: { message: "Run `claude`." } }, { appearance: "dark" });
  assert.ok(shorter.height < height);
});

test("pace rows use the quota grid: rate in the value column, time until empty in the reset column", () => {
  const pace = (label: string, value: string, meta?: string) => ({ group: "Usage pace", label, value, meta });
  const card = {
    sections: [
      [
        { label: "Session", value: "79%", meta: "4h 3m", bar: { fill: 79, remaining: 79 } },
        { ...pace("Session pace", "9%/h", "~2h 53m"), tone: "warning" as const },
        pace("Weekly pace", "No recent use"),
      ],
    ],
  };
  const { svg } = renderUsageCardSvg(card, { appearance: "dark" });
  const x = (value: string) => Number(svg.match(new RegExp(`<text x="([\\d.]+)"[^>]*>${value}</text>`))?.[1]);
  assert.equal(x("9%/h"), x("79%"));
  assert.equal(x("~2h 53m"), x("4h 3m"));
  assert.equal(x("Empty in"), x("4h 3m"));
  assert.match(svg, new RegExp(`fill="${"#EDB665"}">~2h 53m<`));
});
