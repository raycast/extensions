import * as chrono from "chrono-node";

export type Overview = { classes: { name: string; sub_projects?: string[] }[]; projects: { name: string }[] };
export type Parsed = {
  title: string;
  due?: Date;
  time?: string;
  priority?: number;
  area?: string;
  sub_project?: string;
  once?: boolean; // the title holds an "every …" that is not a repeat
};

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
// Words right before a date that mean nothing without it: "essay due by", "report on the". They go only when the date does.
// The "by" of "stop by" or "drop by" belongs to the task and stays, but not that of "every day pass by Friday" (\uE000 is HELD, below).
const VISIT = String.raw`(?<!\uE000\s*)\b(?:stop|drop|swing|pop|pass|com)(?:e|s|es|p?ing|ped)?`;
const BY = String.raw`(?<!${VISIT})\sby`;
const LEAD = new RegExp(
  String.raw`(?:${BY}|\s(?:due|on|before|until|till|for|at|@))*(?:(?:${BY}|\s(?:due|on|before|until|till|for)|(?<=${VISIT}\sby))\s+the)?\s*$`,
  "i",
);
// A real repeat ("every Monday", "gym daily at 6"), not "every slide" or "weekly report".
const REPEAT =
  /\bevery\s+(?:(?:other|single|first|second|third|fourth|last|next|two|three|four|\d+(?:st|nd|rd|th)?)\s+)*(?:(?:day|weekday|weekend|week|month|year|morning|afternoon|evening|night|hour)s?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b|\brepeat(?:s|ing)?\s+(?:daily|weekly|monthly|yearly)\b|\b(?:daily|weekly|monthly|yearly|weekdays)(?=[\s,]*(?:(?:at|on)\s.*|\d.*)?$)/i;
// Words that carry a repeat on, so what follows is not the thing being repeated. Nouns are endless but these are not:
// prepositions, conjunctions, adverbs, determiners and time words. Anything else after "every weekend" is a noun ("shift").
const GOES_ON = new RegExp(
  String.raw`^\s*(?:$|[^\sa-z]|(?:${[
    "about above across after against ahead along alongside among amid around as at because before behind below beneath beside besides between beyond but by circa despite down during except excluding for from given if in including inside into less like minus near nor of off on onto opposite or out outside over past per plus regarding round since so than though through throughout till to toward towards under unless until unto up upon using versus via vs when whenever where wherever whether while with within without yet and",
    "again all almost already also always anytime approx approximately away back both each early either else even ever every exactly except first forever here immediately instead just last late later latest maybe max maximum min minimum more most never no non not now once only online perhaps please precisely promptly quite rather remotely right roughly sharp sometime sometimes somewhere soon sooner still straight then there thrice together too twice usually very",
    "a an the this that these those my our your his her their its some any next due starting start starts beginning ending ends end ideally",
    "noon midnight midday lunchtime bedtime sunrise sunset dawn dusk today tonight tomorrow tmrw eod eow eom eoy urgent asap critical important mornings? afternoons? evenings? nights?",
    "(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:days?)? jan(?:uary)? feb(?:ruary)? mar(?:ch)? apr(?:il)? may june? july? aug(?:ust)? sept?(?:ember)? oct(?:ober)? nov(?:ember)? dec(?:ember)?",
  ]
    .join(" ")
    .split(" ")
    .join(
      "|",
    )}|(?:top|high|medium|low)\s+priority|(?!(?:family|assembly|reply|supply|rally|hourly|daily|nightly|weekly|monthly|quarterly|yearly|early|friendly|elderly)\b)[a-z]+ly)\b)`,
  "i",
);
// Some of those also describe a noun: "every weekend late shift" is a shift, "every weekend late at night" a repeat.
// They are skipped when a word follows, and that word decides.
const DESCRIBES =
  /^(?:\s+(?:early|late|latest|online|urgent|critical|important|max(?:imum)?|min(?:imum)?|due|end|back|right|straight|noon|midnight|midday|lunchtime|bedtime|sunrise|sunset|dawn|dusk|mornings?|afternoons?|evenings?|nights?|(?:mon|tues|wednes|thurs|fri|satur|sun)day|january|february|march|april|may|june|july|august|september|october|november|december)(?=\s+[a-z]))+/i;
// Stands in for "every weekend" in "confirm every weekend shift by eod" while the dates are read.
const HELD = "\uE000";
// Stands in for "eod" while the dates are read.
const EOD = "\uE001";
// Splits "5:30ish" and "Fridayish" while the dates are read, since chrono needs the word to end there.
const ISH = "\uE002";
// Month and day names that are also ordinary words. They count as dates only after a word like "on" or "due".
const VAGUE = /^(may|march|sun|sat|wed|mon|second|now|today's)$/i;

/** Reads a typed task, Todoist-style: "Biology essay due next Fri p1" → title "Biology essay", due, priority, class. */
export function parse(raw: string, places: Overview = { classes: [], projects: [] }, now = new Date()): Parsed {
  let text = ` ${raw.trim()} `;
  const out: Parsed = { title: raw.trim() };
  const cut = (m: RegExpMatchArray) => (text = text.slice(0, m.index) + " " + text.slice(m.index! + m[0].length));
  const cutDate = (at: number, length: number) =>
    (text = text.slice(0, at).replace(LEAD, "") + " " + text.slice(at + length));

  // Priority, on Bearing's scale: 4 urgent … 1 normal. "p1" is the most urgent, as in Todoist.
  const prio: [RegExp, (m: RegExpMatchArray) => number][] = [
    [/\s(?:p|priority\s*)([1-4])(?=\s)/i, (m) => 5 - Number(m[1])],
    [/\s(!{1,3})(?=\s)/, (m) => m[1].length + 1],
    [/\s(?:urgent|asap|critical|top priority)(?=\s)/i, () => 4],
    [/\s(?:high priority|important)(?=\s)/i, () => 3],
    [/\s(?:medium priority)(?=\s)/i, () => 2],
    [/\s(?:low priority)(?=\s)/i, () => 1],
  ];
  for (const [re, value] of prio) {
    const m = text.match(re);
    if (m) {
      out.priority = value(m);
      cut(m);
      break;
    }
  }

  // Class, sub-project or project. Longest name first, so "Biology Lab" beats "Biology".
  const names = [
    ...places.classes.flatMap((c) => [
      ...(c.sub_projects ?? []).flatMap((s) => [
        { key: `${c.name} ${s}`, area: c.name, sub: s },
        { key: s, area: c.name, sub: s },
      ]),
      { key: c.name, area: c.name, sub: undefined },
    ]),
    ...places.projects.map((p) => ({ key: p.name, area: p.name, sub: undefined })),
  ].sort((a, b) => b.key.length - a.key.length);
  const word = (k: string) =>
    k
      .trim()
      .split(/\s+/)
      .map(esc)
      .join(String.raw`[\s/›>-]+`);
  // A "#" tag wins over a class that is only named: "Biology essay #Math" is for Math.
  for (const n of names) {
    const tag = text.match(new RegExp(String.raw`\s(?:(?:for|in|@)\s+)?#${word(n.key)}(?=[\s,.;!?])`, "i"));
    if (tag) {
      out.area = n.area;
      out.sub_project = n.sub;
      cut(tag);
      break;
    }
  }
  if (!out.area) {
    // "#bio" for Biology: a tag can be the start of one name.
    const tag = text.match(/\s#(\w{2,})(?=\s)/);
    const all = tag ? names.filter((n) => norm(n.key).startsWith(norm(tag[1]))) : [];
    const hits = all.filter((n) => norm(n.key).length === Math.min(...all.map((h) => norm(h.key).length)));
    if (tag && hits.length && new Set(hits.map((h) => `${h.area}/${h.sub}`)).size === 1) {
      out.area = hits[0].area;
      out.sub_project = hits[0].sub;
      cut(tag);
    }
  }
  // After a class tag, only that class's sub-projects are still looked for.
  for (const n of out.sub_project ? [] : names.filter((n) => !out.area || (n.area === out.area && n.sub))) {
    // "for Biology", "in Biology" is cut from the title; a plain "Biology essay" keeps the word.
    const marked = text.match(new RegExp(String.raw`\s(?:for|in|@)\s+${word(n.key)}(?=[\s,.;!?])`, "i"));
    const plain = marked ?? text.match(new RegExp(String.raw`(?<=\s)${word(n.key)}(?=[\s,.;!?])`, "i"));
    if (plain) {
      out.area = n.area;
      out.sub_project = n.sub;
      if (marked) cut(marked);
      break;
    }
  }

  // Dates. A repeat ("every Monday") is left in the title for the Mac app, which repeats tasks; the cloud keeps it as text.
  // Mid-sentence and right before a noun it says which ones ("confirm every weekend shift by eod"), so the rest is still read.
  let repeat = text.match(REPEAT);
  let held = "";
  if (repeat && /^every/i.test(repeat[0]) && text.slice(0, repeat.index).trim()) {
    const after = text.slice(repeat.index! + repeat[0].length);
    if (!GOES_ON.test(after.replace(DESCRIBES, "")) && !REPEAT.test(after)) {
      held = repeat[0];
      out.once = true;
      text = text.slice(0, repeat.index) + HELD + after;
      repeat = null;
    }
  }
  if (!repeat) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const plus = (d: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + d);
    const ahead = (wd: number) => plus((wd - today.getDay() + 7) % 7);
    // The next month that has this day: "the 31st" in February is 31 March.
    const nth = (day: number) =>
      [0, 1, 2]
        .map((i) => new Date(today.getFullYear(), today.getMonth() + i, day))
        .find((d) => d.getDate() === day && d >= today)!;
    // The 31st of a shorter month is its last day.
    const inMonth = (which: string, day: string) => {
      const m = today.getMonth() + (/next/i.test(which) ? 1 : 0);
      return new Date(today.getFullYear(), m, Math.min(Number(day), new Date(today.getFullYear(), m + 1, 0).getDate()));
    };
    // What can follow "the 15th" when it is a date, not "the 15th draft".
    // Nor is it one in a list with a noun: "the 3rd and 4th drafts", "the 3rd, 4th, 5th chapters". "due the 15th, …" and
    // "by the 15th, …" are still deadlines, but not "sort by the 3rd, 4th and 5th columns".
    const NTH = String.raw`(?:the\s+)?\d+(?:st|nd|rd|th)`;
    const MONTH = String.raw`\s+(?:(?:on|by|next|this|month),?\s+)*`;
    const SORT = String.raw`(?<!\b(?:sort|group|rank|filter|arrange)\w*\b.*|\border(?:ed|ing)?)`;
    const DUE = String.raw`(?<=\sdue${MONTH}${NTH})|(?<=${SORT}${BY}${MONTH}${NTH})(?=\s*,)`;
    const NOUN = String.raw`\s+(?!(?:at|by|for|in|with|from|before|after|and|or)\b)[a-z]`;
    // One more thing after a comma is a list only if it's plural, and "2nd draft only" or "2nd status report" isn't.
    const PLURAL = String.raw`${NOUN}[a-z]*[^\Wsui]s(?=\s*(?:$|[^\sa-z]|(?:at|by|for|in|with|from|before|after|and|or|of|on|due|next|today|tomorrow)\b))`;
    const LIST = String.raw`(?:[\s,]+${NTH})*[\s,]*(?:and|or|&)\s+${NTH}${NOUN}|(?:\s*,\s*${NTH}){2,}${NOUN}|\s*,\s*${NTH}${PLURAL}`;
    const LISTED = String.raw`(?:${DUE}|(?!${LIST}))`;
    const ENDS = String.raw`${LISTED}(?=\s*(?:$|[,.;!?#@&${EOD}]|(?:at|by|for|in|with|from|before|after|and)\s|\d{1,2}(?::\d\d|\s*[ap]m)|noon\b))`;
    const own: [RegExp, (m: RegExpMatchArray) => Date][] = [
      // Before "next month" alone: "the 15th of next month", "next month on the 15th".
      [
        /\s(?:the\s+)?(3[01]|[12]\d|[1-9])(?:st|nd|rd|th)\s+(?:of\s+)?(next|this)\s+month(?=[\s,.;!?])/i,
        (m) => inMonth(m[2], m[1]),
      ],
      [
        new RegExp(
          String.raw`\s(next|this)\s+month,?\s+(?:on\s+)?the\s+(3[01]|[12]\d|[1-9])(?:st|nd|rd|th)${ENDS}`,
          "i",
        ),
        (m) => inMonth(m[1], m[2]),
      ],
      [/\stonight(?=[\s,.;!?])/i, () => today],
      [/\s(?:eow|end of (?:the )?week)(?=[\s,.;!?])/i, () => ahead(5)],
      [/\s(?:this )?weekend(?=[\s,.;!?])/i, () => ahead(6)],
      [/\s(?:eom|end of (?:the )?month)(?=[\s,.;!?])/i, () => new Date(today.getFullYear(), today.getMonth() + 1, 0)],
      [/\s(?:eoy|end of (?:the )?year)(?=[\s,.;!?])/i, () => new Date(today.getFullYear(), 11, 31)],
      [/\snext week(?=[\s,.;!?])/i, () => plus(((8 - today.getDay()) % 7) + (today.getDay() === 1 ? 7 : 0) || 7)],
      [/\snext month(?=[\s,.;!?])/i, () => new Date(today.getFullYear(), today.getMonth() + 1, 1)],
      [/\s(?:tmrw|tmr|tmw|2moro)(?=[\s,.;!?])/i, () => plus(1)],
      [
        // Only as a date: "due the 5th at 9am", not "the 2nd draft" or "the 15th of June", which chrono reads.
        new RegExp(
          String.raw`(?:\s(?:on|due|before|until|till)|${BY}|(?<=${VISIT}\sby))\s+the\s+(3[01]|[12]\d|[1-9])(?:st|nd|rd|th)${ENDS}`,
          "i",
        ),
        (m) => nth(Number(m[1])),
      ],
    ];
    // "eod" is the end of a day named with it ("Friday eod", "by eod Wed", "tomorrow … by eod"), or else of today:
    // the day in "send Friday agenda by eod" or "plan next week by eod" is part of the task.
    text = text.replace(/\s(?:eod|end of (?:the )?day)(?=[\s,.;!?])/i, ` ${EOD}`);
    const eod = text.includes(EOD);
    const beside = (at: number, length: number) =>
      new RegExp(String.raw`${EOD}[\s,]*(?:on\s+)?$`, "i").test(text.slice(0, at)) ||
      new RegExp(String.raw`^[\s,]*(?:(?:by|at|before)\s+)?${EOD}`, "i").test(text.slice(at + length));
    const named = (at: number, day: string) =>
      !eod ||
      (beside(at, day.length) && !/^\s*(?:(?:this|next)\s+(?:week|month|year)|(?:this\s+)?weekend)$/i.test(day)) ||
      /\sdue(?:\s+(?:on|by))?(?:\s+the)?\s*$/i.test(text.slice(0, at)) ||
      // "on Friday about rent", not "on the weekend shift"
      ((/^on\s/i.test(day) || /\s(?:on|by)(?:\s+the)?\s*$/i.test(text.slice(0, at))) &&
        GOES_ON.test(text.slice(at + day.length).replace(DESCRIBES, ""))) ||
      /^\s*(?:tom|tmr|tmw|2mo)/i.test(day);
    // "due tomorrow" or "by Friday" wins over a day that is part of the task: "send Friday agenda due tomorrow".
    const marked = (at: number, day = "") =>
      new RegExp(String.raw`(?:\sdue|${BY})(?:\s+(?:on|by))?(?:\s+the)?\s*$`, "i").test(text.slice(0, at)) ||
      /^\s(?:due|by)\s/i.test(day);
    const dated = (r: chrono.ParsedResult) => (["day", "weekday", "month"] as const).some((c) => r.start.isCertain(c));
    const mine = own.flatMap(([re, date]) => {
      const m = text.match(re);
      return m && (/\s(?:tonight|the\s+\d+\w+)$/i.test(m[0]) || named(m.index!, m[0]))
        ? [{ date: date(m), index: m.index!, text: m[0], marked: marked(m.index!, m[0]) }]
        : [];
    });
    const pick = mine.find((m) => m.marked) ?? mine[0];
    if (
      pick &&
      (pick.marked || !chrono.parse(text, now, { forwardDate: true }).some((r) => dated(r) && marked(r.index)))
    ) {
      out.due = pick.date;
      cutDate(pick.index, pick.text.length);
    }
    text = text.replace(
      /(\d\s*[ap]m|\d:\d\d|\bnoon|\bat\s+(?:1[0-2]|[1-9])|\b(?:mon|tues|wednes|thurs|fri|satur|sun|to)day|\btomorrow)(?=ish\b)/gi,
      `$1${ISH}`,
    );
    const hits = chrono.parse(text, now, { forwardDate: true }).filter((r) => {
      let after = text.slice(r.index + r.text.length);
      // "5pm-ish" and "due Fri-ish" are dates, "a Friday-ish sweater" isn't.
      const rest = after.replace(/^[-\uE002]ish\b(?![-'’]\w)/i, "");
      if (rest !== after && (r.start.isCertain("hour") || GOES_ON.test(rest.replace(DESCRIBES, "")))) {
        (r as { text: string }).text += after.slice(0, 4);
        after = rest;
      }
      // "Friday's post", "a Friday-themed poster"
      if (/^['’]s\b/i.test(after) || (/^[-\uE002][a-z]/i.test(after) && !r.start.isCertain("hour"))) return false;
      const before = text.slice(0, r.index).trimEnd().split(/\s+/).pop() ?? "";
      return (
        !VAGUE.test(r.text) ||
        /^(due|by|on|until|till|before|this|next)$/i.test(before) ||
        (/^(mon|wed|sat|sun)$/i.test(r.text) && beside(r.index, r.text.length)) // "by eod Wed"
      );
    });
    const days = out.due ? [] : hits.filter((r) => dated(r) && named(r.index, r.text));
    const on = days.find((r) => marked(r.index)) ?? days[0];
    // "pay rent the 1st", with no "on" or "due", only where nothing else is a date and no noun can follow.
    const bare =
      out.due || on
        ? null
        : text.match(
            new RegExp(
              String.raw`(?<!\b(?:and|or|vs|than))\sthe\s+(3[01]|[12]\d|[1-9])(?:st|nd|rd|th)(?=\s*(?:$|[.;!?#@${EOD}]|at\s|\d{1,2}(?::\d\d|\s*[ap]m)|noon\b))`,
              "i",
            ),
          );
    if (bare) out.due = nth(Number(bare[1]));
    if (eod && !on) out.due ??= today;
    // The time can sit apart from the date: "call at 5pm with Sam on Friday".
    const at = on?.start.isCertain("hour") ? on : hits.find((r) => r !== on && r.start.isCertain("hour") && !dated(r));
    if (on) out.due = new Date(on.start.get("year")!, on.start.get("month")! - 1, on.start.get("day")!);
    if (at) {
      const hour = at.start.get("hour")!;
      const min = at.start.get("minute") ?? 0;
      // A leading zero is a 24-hour clock ("08:00"), but the minutes of "8:00" aren't one.
      const vague = !at.start.isCertain("meridiem") && !/(?<![:\d])0\d:|\bat\s+0\d\b/i.test(at.text);
      const morning = raw.match(/\bmorning\b/i); // "tomorrow morning at 5", not "write morning brief at 5"
      const am = !!morning && GOES_ON.test(raw.slice(morning.index! + morning[0].length));
      // "at 3" is the afternoon, and "tonight at 8" the evening.
      const pm = vague && !am && hour > 0 && (hour < 7 || (hour < 12 && /\b(tonight|evening)\b/i.test(raw)));
      const day = out.due ?? today;
      const when = new Date(day.getFullYear(), day.getMonth(), day.getDate(), pm ? hour + 12 : hour, min);
      if (at.start.isCertain("timezoneOffset")) {
        // "5pm PST" is saved as that moment on this clock, which can be another day.
        const [y, m, d] = (["year", "month", "day"] as const).map((c) => at.start.get(c)!);
        when.setTime(when.getTime() + at.start.date().getTime() - new Date(y, m - 1, d, hour, min).getTime());
      }
      // A time alone means its next occurrence.
      if (!out.due) {
        when.setDate(when.getDate() - 1);
        while (when <= now) when.setDate(when.getDate() + 1);
      }
      out.due = new Date(when.getFullYear(), when.getMonth(), when.getDate());
      out.time = `${String(when.getHours()).padStart(2, "0")}:${String(when.getMinutes()).padStart(2, "0")}`;
    }
    const cuts = [on, at, bare && { index: bare.index!, text: bare[0] }].filter((r) => !!r);
    for (const r of [...new Set(cuts)].sort((x, y) => y.index - x.index)) cutDate(r.index, r.text.length);
    if (eod) cutDate(text.indexOf(EOD), 1);
  }

  const title = text
    .replace(HELD, () => held)
    .replaceAll(ISH, "")
    .replace(/\s+/g, " ")
    .replace(/ (?=[,;])/g, "")
    .replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, "");
  out.title = title || raw.trim();
  return out;
}

/** add_task arguments for typed text, read against this account's classes and projects. */
export async function addParsed(text: string): Promise<Record<string, unknown>> {
  const { read, key } = await import("./bearing");
  const places = await read<Overview>("get_overview"); // if this fails, nothing is saved: "#bio" must not vanish unnoticed
  const p = parse(text, places);
  return {
    title: p.title,
    typed: !p.once, // the Mac app also reads repeats ("every Monday") left in the title
    ...(p.due && { due: key(p.due) }),
    ...(p.time && { time: p.time }),
    ...(p.priority && { priority: p.priority }),
    ...(p.area && { area: p.area }),
    ...(p.sub_project && { sub_project: p.sub_project }),
  };
}
