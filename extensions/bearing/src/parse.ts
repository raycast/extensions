import * as chrono from "chrono-node";

export type Overview = { classes: { name: string; sub_projects?: string[] }[]; projects: { name: string }[] };
export type Parsed = {
  title: string;
  due?: Date;
  time?: string;
  priority?: number;
  area?: string;
  sub_project?: string;
};

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
// Words that come before a date or a class and mean nothing without it.
const LEAD = String.raw`(?:due|by|on|before|until|till|for|in|at|@|#)`;
// Month and day names that are also ordinary words. They count as dates only after a word like "on" or "due".
const VAGUE = /^(may|march|sun|sat|wed|mon|second|now|today's)$/i;

/** Reads a typed task, Todoist-style: "Biology essay due next Fri p1" → title "Biology essay", due, priority, class. */
export function parse(raw: string, places: Overview = { classes: [], projects: [] }, now = new Date()): Parsed {
  let text = ` ${raw.trim()} `;
  const out: Parsed = { title: raw.trim() };
  const cut = (m: RegExpMatchArray) => (text = text.slice(0, m.index) + " " + text.slice(m.index! + m[0].length));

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
  for (const n of names) {
    // "#Biology", "for Biology", "in Biology" is cut from the title; a plain "Biology essay" keeps the word.
    const marked = text.match(new RegExp(String.raw`\s(?:#|(?:for|in|@)\s+#?)${word(n.key)}(?=[\s,.;!?])`, "i"));
    const plain = marked ?? text.match(new RegExp(String.raw`(?<=[\s#])${word(n.key)}(?=[\s,.;!?])`, "i"));
    if (plain) {
      out.area = n.area;
      out.sub_project = n.sub;
      if (marked) cut(marked);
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

  // Dates. A repeat ("every Monday") is left in the title for the Mac app, which repeats tasks; the cloud keeps it as text.
  if (!/\bevery\b|\b(?:daily|weekly|monthly|yearly|weekdays)\b/i.test(text)) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const plus = (d: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + d);
    const ahead = (wd: number) => plus((wd - today.getDay() + 7) % 7);
    const own: [RegExp, (m: RegExpMatchArray) => Date][] = [
      [/\s(?:eod|end of (?:the )?day|tonight)(?=[\s,.;!?])/i, () => today],
      [/\s(?:eow|end of (?:the )?week)(?=[\s,.;!?])/i, () => ahead(5)],
      [/\s(?:this )?weekend(?=[\s,.;!?])/i, () => ahead(6)],
      [/\s(?:eom|end of (?:the )?month)(?=[\s,.;!?])/i, () => new Date(today.getFullYear(), today.getMonth() + 1, 0)],
      [/\s(?:eoy|end of (?:the )?year)(?=[\s,.;!?])/i, () => new Date(today.getFullYear(), 11, 31)],
      [/\snext week(?=[\s,.;!?])/i, () => plus(((8 - today.getDay()) % 7) + (today.getDay() === 1 ? 7 : 0) || 7)],
      [/\snext month(?=[\s,.;!?])/i, () => new Date(today.getFullYear(), today.getMonth() + 1, 1)],
      [/\s(?:tmrw|tmr|tmw|2moro)(?=[\s,.;!?])/i, () => plus(1)],
      [
        /\s(?:on )?the (\d{1,2})(?:st|nd|rd|th)(?=[\s,.;!?])/i,
        (m) => {
          const d = new Date(today.getFullYear(), today.getMonth(), Number(m[1]));
          return d < today ? new Date(today.getFullYear(), today.getMonth() + 1, Number(m[1])) : d;
        },
      ],
    ];
    for (const [re, date] of own) {
      const m = text.match(re);
      if (m) {
        out.due = date(m);
        cut(m);
        break;
      }
    }
    const hits = chrono.parse(text, now, { forwardDate: true }).filter((r) => {
      const before = text.slice(0, r.index).trimEnd().split(/\s+/).pop() ?? "";
      return !VAGUE.test(r.text) || /^(due|by|on|until|till|before|this|next)$/i.test(before);
    });
    const dated = (r: chrono.ParsedResult) => (["day", "weekday", "month"] as const).some((c) => r.start.isCertain(c));
    const on = out.due ? undefined : hits.find(dated);
    // The time can sit apart from the date: "call at 5pm with Sam on Friday".
    const at = on?.start.isCertain("hour") ? on : hits.find((r) => r !== on && r.start.isCertain("hour") && !dated(r));
    if (at) {
      let h = at.start.get("hour")!;
      const vague = !at.start.isCertain("meridiem") && !/\b0\d/.test(at.text);
      // "at 3" is the afternoon, and "tonight at 8" the evening.
      if (vague && h > 0 && (h < 7 || (h < 12 && /\b(tonight|evening)\b/i.test(raw)))) h += 12;
      const min = at.start.get("minute") ?? 0;
      out.time = `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
      // A time alone means its next occurrence.
      if (!on && !out.due) out.due = plus(h * 60 + min > now.getHours() * 60 + now.getMinutes() ? 0 : 1);
    }
    if (on) {
      const d = on.start.date();
      out.due = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }
    for (const r of [...new Set([on, at])].filter((r) => r !== undefined).sort((x, y) => y.index - x.index))
      text = text.slice(0, r.index) + " " + text.slice(r.index + r.text.length);
  }

  // Connectors left dangling once their date or class is gone: "essay due" → "essay".
  const title = text
    .replace(new RegExp(String.raw`\s${LEAD}(?=\s*$)`, "i"), " ")
    .replace(new RegExp(String.raw`\s${LEAD}\s+(?=${LEAD}\s)`, "gi"), " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, "");
  out.title = title || raw.trim();
  return out;
}

/** add_task arguments for typed text, read against this account's classes and projects. */
export async function addParsed(text: string): Promise<Record<string, unknown>> {
  const { read, key } = await import("./bearing");
  const places = await read<Overview>("get_overview").catch(() => undefined);
  const p = parse(text, places);
  return {
    title: p.title,
    typed: true, // the Mac app also reads repeats ("every Monday") left in the title
    ...(p.due && { due: key(p.due) }),
    ...(p.time && { time: p.time }),
    ...(p.priority && { priority: p.priority }),
    ...(p.area && { area: p.area }),
    ...(p.sub_project && { sub_project: p.sub_project }),
  };
}
