// Written by araclar/build_ide.py from the VS Code extension. Change it there.

// The text of every answer, and the reading of what people type. No editor API and no network, so plain Node can
// test it. The Raycast extension uses the same file (copied by araclar/build_ide.py), the JetBrains plugin is tested
// against the same expected texts (ide/test/cases.json).

const NOTE = 'Reference information from official sources, not legal advice.';

const ROUTES = [
  ['paris', 'Paris Convention'],
  ['pct', 'PCT'],
  ['madrid', 'Madrid System'],
  ['hague', 'Hague System'],
  ['eu', 'European Union (EUIPO)'],
  ['benelux', 'Benelux (BOIP)'],
  ['epo', 'European Patent Convention (EPO)'],
  ['epoExtension', 'EPO extension agreement'],
  ['epoValidation', 'EPO validation agreement'],
  ['eapo', 'Eurasian Patent Convention (EAPO)'],
  ['oapi', 'OAPI'],
  ['aripoHarare', 'ARIPO, Harare Protocol'],
  ['aripoBanjul', 'ARIPO, Banjul Protocol'],
];

// Same wording as the deadline calculator on iprwise.com.
const CALENDAR = {
  official: "the office's official list of closure days.",
  rule: 'closure days computed from the governing rule. Unscheduled closures are not included.',
  partial:
    'incomplete for this year, only fixed-date holidays are loaded. The real last day may be later, never earlier.',
  weekends:
    'no official closure list is loaded for this year, only weekends were skipped. The real last day may be later, never earlier.',
};

const NICE = {
  deleted: 'DELETED in the 2027 version',
  reworded: 'REWORDED in the 2027 version',
  newWording: 'NEW WORDING in the 2027 version',
  added: 'NEW ENTRY in the 2027 version',
  updated: 'still valid, the entry was updated in the 2027 version',
  moved: 'MOVED to another class in the 2027 version',
  unchanged: 'unchanged',
  notFound: 'not in the Nice alphabetical list or class headings (check the exact wording)',
};

const COMMA_HINT =
  'Separate the terms with semicolons or new lines. A comma stays inside a term, as in "computer software, recorded".';

// An amount that is not known must not look like a fee of 0.
const money = (n) => (typeof n === 'number' ? n.toLocaleString('en-US') : 'not known');
const plain = (s) => String(s ?? '').replace(/\s\u2014\s/g, ', ');

/* ------------------------------------------------------------------ deadlines */

const PRECISION = { estimated: ' (estimate)', earliest: ' (estimate, earliest possible day)' };
const OPPOSITION =
  "If the refusal is based on a third party's opposition, the period can be shorter; at some offices also if the holder is resident or established in that country. Read the basis and the period in the refusal notice before you rely on a date.";
const CONFIRM = 'Confirm the last day on the official refusal notice; the period printed there prevails.';
const PRIORITY =
  'A priority date marked "(estimated)" is not on record, so the real deadline can be earlier. Read the priority date in WIPO PATENTSCOPE before you rely on a day.';

const UNIT = { ay: 'month', month: 'month', gun: 'day', day: 'day', isgunu: 'working day', workday: 'working day' };
const FROM = {
  ofis: "the date of the office's refusal letter",
  alindi: 'the day the holder received the refusal',
  wipo: "WIPO's notification",
  wipo_alis: 'the day WIPO received the refusal',
  ofis_bulteni: "publication in the office's gazette",
};

const dated = (day, precision, weekday) => `${day}${weekday ? `, ${weekday}` : ''}${PRECISION[precision] || ''}`;
const periodText = (p) =>
  p?.n && UNIT[p.unit] && FROM[p.from] ? `${p.n} ${UNIT[p.unit]}${p.n === 1 ? '' : 's'} from ${FROM[p.from]}` : '';

const closedDays = (days) => days.map((day) => `${day.date} (${plain(day.label)})`).join(', ');

const dateAt = (now, hours) => new Date(+now + hours * 3600000).toISOString().slice(0, 10);

/** Today where the user is, as YYYY-MM-DD. toISOString alone gives yesterday during the first hours of the day. */
const localToday = (now = new Date()) => dateAt(now, -now.getTimezoneOffset() / 60);

/** The first and the last date that any place on Earth has at this moment. */
const today = (now) => ({ first: dateAt(now, -12), last: dateAt(now, 14) });

/** A period ends by the clock of the office. A day has passed for certain only when it is over everywhere. */
function clockLines(days, now) {
  const { first, last } = today(now);
  const reached = [...new Set(days)].filter((day) => day && day <= last).sort();
  const say = (list, one, many, rest) =>
    list.length ? [`${list.join(' and ')} ${list.length > 1 ? many : one} ${rest}`] : [];
  return [
    ...say(
      reached.filter((day) => day < first),
      'has',
      'have',
      'passed. Check at once whether an extension or another remedy is open.',
    ),
    ...say(
      reached.filter((day) => day >= first),
      'ends',
      'end',
      'by the clock of the office, not by yours. Check the time there now.',
    ),
  ];
}

/** A start date with the wrong year gives a last day that is a year late. */
const futureLines = (day, now) =>
  day > today(now).last ? [`CHECK FIRST. The date entered, ${day}, is still to come. Check the year.`] : [];

/** What the last day rests on. An unknown calendar must not look like a complete one. */
const calendarLines = (d, rule) => [
  `Calendar: ${CALENDAR[d.calendarStatus] || "not confirmed for this year. Check the office's own list of closure days."}`,
  ...(d.calendarSource ? [`  Source: ${d.calendarSource}`] : []),
  ...(rule ? [`Rule for closure days: ${plain(rule)}`] : []),
];

/** The periods that the main day of a Madrid refusal does not cover. `above`: the line must stand over the main day. */
function otherPeriods(d, mainDay) {
  const lines = [];
  const o = d?.opposition;
  if (d?.basis !== 'opposition') {
    if (o?.status === 'needs_order') {
      lines.push({
        above: true,
        text: `If the refusal is based on an opposition: ${plain(o.ruleText)}. No day can be calculated from the refusal date; read the answer date in that order at once.`,
      });
    } else if (o?.status === 'ok' && o.dueDate) {
      lines.push({
        above: o.dueDate < mainDay,
        day: o.dueDate,
        text: `If the refusal is based on an opposition: ${dated(o.dueDate, o.precision)}. ${periodText(o.period) || plain(o.ruleText)}`,
      });
    } else if (o?.status !== 'no_opposition') lines.push({ above: true, text: OPPOSITION });
  }
  const h = d?.localHolder;
  if (h?.finalDate) {
    lines.push({
      above: h.finalDate < mainDay,
      day: h.finalDate,
      text: `If the holder is resident or established in the country of the office: ${dated(h.finalDate, h.precision || d.precision)}. ${h.n} ${UNIT[h.unit] || 'month'}s`,
    });
  }
  return lines;
}

/** The main day with the other periods around it: warnings without a day first, then the days, the earliest on top. */
function answerLines(main, others, now) {
  const byDay = (a, b) => (a.day || '').localeCompare(b.day || '');
  const texts = (above) =>
    others
      .filter((x) => Boolean(x.above) === above)
      .sort(byDay)
      .map((x) => x.text);
  return [
    ...texts(true).map((text) => `CHECK FIRST. ${text}`),
    main.text,
    ...texts(false),
    ...clockLines(
      [main, ...others].map((x) => x.day),
      now,
    ),
  ];
}

function deadlineText(d, now) {
  const madrid = d.event === 'madrid_ref_2';
  const out = [`${plain(d.officeName)}: ${plain(d.eventLabel)}`];
  // The end of a registration and a period of the user's own may well start in the future.
  if (!['tm_renewal_6', 'custom'].includes(d.event)) out.push(...futureLines(d.startDate, now));
  if (d.dueDate) {
    const lead = !madrid ? 'Last day' : d.basis === 'opposition' ? 'Based on an opposition' : 'Raised by the office';
    const main = { day: d.dueDate, text: `${lead}: ${dated(d.dueDate, d.precision, d.weekday)}` };
    out.push(...answerLines(main, madrid ? otherPeriods(d, d.dueDate) : [], now));
  } else {
    out.push('No day calculated. Read the note below.');
  }
  out.push('');
  if (d.ruleText) out.push(`Period: ${plain(d.ruleText)}`);
  const startType = { office: ' (date on the refusal letter)', wipo: ' (WIPO notification)' }[d.dateType] || '';
  out.push(
    `Date entered: ${d.startDate}${madrid && !d.dateTypeUnknown ? startType : ''}${
      d.countedFrom && d.countedFrom !== d.startDate ? `. Counted from ${d.countedFrom}` : ''
    }`,
  );
  if (d.dateTypeUnknown) {
    out.push(
      'It is not known whether this is the WIPO notification date or the date on the refusal letter. The way of counting that gives the earlier day is shown.',
    );
  }
  if (d.extended) {
    out.push(
      `Nominal end: ${d.baseDate} (${d.baseWeekday}). Moved because the office is closed on ${closedDays(d.skippedDays || [])}`,
    );
  }
  if (d.warning) out.push(`Note: ${plain(d.warning)}`);
  if (madrid) out.push(CONFIRM);
  out.push('');
  if (d.dueDate) out.push(...calendarLines(d, d.rule));
  if (d.periodSource) out.push(`Source of the period: ${d.periodSource}`);
  out.push(`Calculator: ${d.url}`);
  return out.join('\n');
}

/** Texts of the register write their days without saying that they are estimates and what can shorten them. */
function registerText(text, now = new Date()) {
  const marked = String(text || '')
    .replace(/respond by (\d{4}-\d{2}-\d{2})(?! \(estimate)/g, 'respond by $1 (estimate)')
    .replace(/( \(estimated\) · deadline \d{4}-\d{2}-\d{2})(?! \(estimate)/g, '$1 (estimate)');
  const lines = marked.split('\n');
  const open = lines.filter((line) => /respond by \d|deadline unknown/.test(line) && !/ · closed/.test(line));
  if (open.length) {
    const days = open.flatMap((line) => [...line.matchAll(/respond by (\S+)/g)].map((m) => m[1]));
    return [`CHECK FIRST. ${OPPOSITION}`, '', ...lines, '', ...clockLines(days, now), CONFIRM].join('\n');
  }
  return lines.some((line) => / \(estimated\) · deadline /.test(line))
    ? `CHECK FIRST. ${PRIORITY}\n\n${marked}`
    : marked;
}

/** `r.pack` is the refusal pack, `r.periods` its shorter periods, `r.register` a second, recorded refusal. */
function refusalText(r, now) {
  const p = r.pack;
  const d = p.deadline || {};
  const status = p.refusalStatus;
  const closed = status?.status === 'closed';
  const out = [
    `Madrid refusal: ${[p.markName && `"${plain(p.markName)}"`, p.irn && `IRN ${p.irn}`, p.officeCode].filter(Boolean).join(', ')}`,
  ];
  const others = (p.openRefusalCount || 0) - ((status && !closed) || r.register ? 1 : 0);
  if (others > 0) {
    out.push(
      `CHECK FIRST. ${others} more open ${others === 1 ? 'refusal is' : 'refusals are'} on record for this registration, by this or another office, not covered here. Look up the registration to see all.`,
    );
  }
  if (r.byRecord && !status) {
    out.push(
      `IPRwise has no provisional refusal${p.officeCode ? ` by ${p.officeCode}` : ''} on record for this registration. Check WIPO Madrid Monitor before you rely on this.${
        periodText(d.period) ? ` The usual period there is ${periodText(d.period)}.` : ''
      }`,
    );
  } else if (closed) {
    out.push('WIPO records this refusal as closed. No response day is shown.');
  } else if (!d.finalDate) {
    out.push(
      `No day calculated.${periodText(d.period) ? ` Period: ${periodText(d.period)}.` : ''} Take the last day from the refusal notice.`,
      `CHECK FIRST. ${OPPOSITION}`,
    );
  } else {
    const estimate = d.estimated || d.latestDate ? ' (estimate)' : '';
    const later = d.latestDate ? ` at the earliest. ${d.latestDate} only if the letter arrived on the gazette day` : '';
    const periods = otherPeriods(r.periods, d.finalDate);
    if (r.typed) out.push(...futureLines(r.typed, now));
    const recorded = r.register?.finalDate;
    if (recorded) {
      periods.push({
        above: recorded < d.finalDate,
        day: recorded,
        text: `WIPO's register shows a refusal by ${p.officeCode} ${r.register.gazette ? 'with the gazette day' : 'notified on'} ${r.register.notified}: respond by ${recorded} (estimate)`,
      });
    }
    out.push(
      ...answerLines(
        { day: d.finalDate, text: `Raised by the office: respond by ${d.finalDate}${estimate}${later}` },
        periods,
        now,
      ),
    );
    out.push('');
    if (r.notified) {
      out.push(
        d.latestDate
          ? `Notification date not confirmed: WIPO shows the gazette day ${r.notified}`
          : `WIPO notification: ${r.notified}`,
      );
    }
    if (r.status === 'none' || r.status === 'closed') {
      out.push(
        `WIPO's register shows ${r.status === 'none' ? 'no refusal' : 'a closed refusal'} by ${p.officeCode} for this registration. Check the number and the date.`,
      );
    }
    if (status?.type) out.push(`Refusal: ${status.type}`);
    if (periodText(d.period)) {
      out.push(
        `Period: ${periodText(d.period)}${d.period.shortestUsed ? ' (the shortest period this office states)' : ''}${
          d.localHolder?.applied ? ", for a holder in that country: WIPO's register shows an address there" : ''
        }`,
      );
    }
    if (d.extended && d.skippedDays?.length) {
      out.push(`Nominal end: ${d.rawDate}. Moved because the office is closed on ${closedDays(d.skippedDays)}`);
    }
    if (d.halfDay) {
      out.push(
        `${d.halfDay.date} is a half-day holiday at the office. The period is not extended: act before it closes.`,
      );
    }
    if (d.makeupDay) {
      out.push(`${d.makeupDay} falls on a weekend, but the office works that day. The period is not extended.`);
    }
    out.push(CONFIRM, '', ...calendarLines(d, d.statuteRule));
  }

  const terms = p.goods?.terms || [];
  const wording = new Map(
    (p.goods?.mgsSuggestions || []).filter((m) => m.found).map((m) => [m.term, m.acceptedWording]),
  );
  if (terms.length) out.push('', 'Refused terms');
  for (const t of terms) {
    out.push(
      `${t.term}: ${NICE[t.status] || t.status}${t.class ? `, class ${t.class}` : ''}${
        wording.get(t.term) ? `; wording accepted by WIPO MGS: "${wording.get(t.term)}"` : ''
      }${t.suggested2027 ? `; 2027 wording: "${t.suggested2027}"` : ''}`,
    );
  }
  if (terms.some((t) => t.status === 'notFound' && t.term.includes(','))) out.push(COMMA_HINT);
  for (const [label, fact] of [
    ['Local agent', p.facts?.localAgent],
    ['Power of attorney', p.facts?.poa],
  ]) {
    if (fact?.value)
      out.push('', `${label}: ${plain(fact.value)}`, ...(fact.source ? [`  Source: ${fact.source}`] : []));
  }
  out.push(...counselLines(p.localCounsel || []), '');
  for (const [label, url] of [
    [`Refusal notice${r.status ? ' on record' : ''} (PDF)`, p.links?.wipoPdfUrl],
    ['WIPO Madrid Monitor', p.links?.wipoMonitorUrl],
    ['Refusal reader', p.links?.refusalReaderUrl],
  ]) {
    if (url) out.push(`${label}: ${url}`);
  }
  return out.join('\n').trimEnd();
}

/* -------------------------------------------------------------- other answers */

/** Only checked members may stand under the word "verified". */
function counselLines(items) {
  const row = (x) => [
    `${[x.name, x.firm, x.city].filter(Boolean).map(plain).join(', ')}${x.titles ? ` (${plain(x.titles)})` : ''}`,
    ...(x.profileUrl ? [`  ${x.profileUrl}`] : []),
  ];
  const verified = items.filter((x) => x.verified === true);
  const others = items.filter((x) => x.verified !== true);
  return [
    ...(verified.length ? ['', 'Verified IPRwise members', ...verified.flatMap(row)] : []),
    ...(others.length ? ['', 'Directory records from public sources, not verified', ...others.flatMap(row)] : []),
  ];
}

function attorneysText(d) {
  const lines = counselLines(d.items || []);
  return [
    `IP attorneys: ${d.country} (${d.iso})`,
    ...(lines.length ? lines : ['', 'No record for this search yet.']),
    '',
    `Whole directory: ${d.directoryUrl}`,
  ].join('\n');
}

function countryText(d) {
  const out = [`${d.country} (${d.iso}), checked on ${d.checkedDate}`, ''];
  if (!d.hasFacts) out.push('IPRwise has no checked facts for this country yet.');
  for (const fact of d.facts || []) {
    out.push(`${fact.label}: ${plain(fact.value)}`);
    for (const source of new Set([fact.source, fact.source2])) if (source) out.push(`  Source: ${source}`);
  }
  const routes = d.filingRoutes;
  if (routes && routes.isListed) {
    const joined = ROUTES.filter(([key]) => routes[key]);
    out.push(
      '',
      `Filing routes on ${routes.checkedDate}: ${
        joined
          .map(([key, name]) => (typeof routes[key] === 'string' ? `${name} (since ${routes[key]})` : name))
          .join('; ') || 'none'
      }`,
    );
    const missing = ROUTES.slice(0, 4).filter(([key]) => !routes[key]);
    if (missing.length) out.push(`Not a member: ${missing.map(([, name]) => name).join('; ')}`);
  }
  out.push('', `Local attorneys: ${d.directoryUrl}`);
  return out.join('\n');
}

function feesText(d) {
  const out = [
    `Official trademark filing fees for ${d.classes} ${d.classes === 1 ? 'class' : 'classes'}, checked on ${d.checkedDate}`,
    '',
  ];
  for (const o of d.offices) {
    out.push(
      `${plain(o.name)}: ${o.options.map((x) => `${o.currency} ${money(x.total)} (${plain(x.label)})`).join('; ')}`,
    );
    out.push(`  ${o.effective ? `In force since ${o.effective}. ` : ''}Source: ${o.source}`);
  }
  const m = d.madridQuote;
  if (m) {
    out.push(
      '',
      `One Madrid application for these offices: ${m.currency} ${money(m.total)}`,
      `  Basic fee ${money(m.basic)} (${d.colorMark ? 'mark in colour' : 'mark not in colour'})${
        m.supplementary ? `, supplementary fee ${money(m.supplementary)}` : ''
      }, designations ${money(m.designationTotal)}: ${m.rows.map((row) => `${row.code} ${money(row.fee)}`).join(', ')}`,
      `  Source: ${m.source}`,
    );
  }
  out.push('', 'Attorney fees are not included.', `Calculator: ${d.url}`);
  return out.join('\n');
}

function niceMatch(m) {
  const place = m.heading ? `class ${m.class} heading` : `class ${m.class}, basic no. ${m.no}`;
  let detail = '';
  if (m.status === 'reworded') detail = `; 2027 wording: "${m.newWording}"`;
  else if (m.status === 'newWording') detail = `; 2026 wording was "${m.oldWording}"`;
  else if (m.status === 'updated') detail = `; 2027 entry: "${m.newWording}"`;
  else if (m.status === 'deleted') {
    detail = m.related.length
      ? `; related 2027 entry (IPRwise suggestion, not a WIPO concordance): ${m.related.map((r) => `${r.no} "${r.en}"`).join('; ')}`
      : '; no direct equivalent in the 2027 list';
  } else if (m.frenchOnly) detail = '; only the French text changed';
  return `${NICE[m.status] || m.status} (${place}${detail})`;
}

const niceTerm = (t) => (t.matches.length ? t.matches.map(niceMatch).join(' | ') : NICE[t.status] || t.status);

function niceText(d) {
  const out = [`Nice Classification ${d.edition}, in force from ${d.effectiveDate}`, ''];
  for (const t of d.terms) out.push(`${t.term}: ${niceTerm(t)}`);
  if (d.terms.some((t) => t.status === 'notFound' && t.term.includes(','))) out.push('', COMMA_HINT);
  out.push('', `Full checker: ${d.url}`);
  return out.join('\n');
}

const madridText = (d, now) =>
  registerText(d.summary, now) +
  (d.wipoUrl && !d.summary.includes(d.wipoUrl) ? `\n\nWIPO Madrid Monitor: ${d.wipoUrl}` : '');

const TEXT = {
  country: countryText,
  deadline: deadlineText,
  refusal: refusalText,
  fees: feesText,
  nice2027: niceText,
  madrid: madridText,
  attorneys: attorneysText,
  tool: (d, now) => registerText(d.text, now),
};

/** An answer of client.js as plain text. */
const answerText = (d, now = new Date()) => `${TEXT[d.type](d, now)}\n\n${NOTE}`;

/** Plain text for a Markdown view: server text cannot turn into formatting or into a link with another target. */
const toMarkdown = (text) =>
  text
    .split(/(https?:\/\/[^\s<>"')\]]+)/)
    .map((part, i) => (i % 2 ? `<${part}>` : part.replace(/[\\`*_{}[\]()#+\-.!|<>~]/g, '\\$&').replace(/\n/g, '  \n')))
    .join('');

/* --------------------------------------------------------------- typed input */

/** Goods and services as [{ term, start, end }]. The server splits the same way: semicolons and new lines, never commas. */
function splitTerms(text) {
  const out = [];
  for (const piece of String(text || '').matchAll(/[^;\r\n]+/g)) {
    const prefix = /^\s*(?:(?:class|cl\.?|int\.\s*cl\.?)\s*\d{1,2}\s*[:.-]?)?\s*/i.exec(piece[0])[0];
    const term = piece[0].slice(prefix.length).trimEnd();
    const start = piece.index + prefix.length;
    if (term) out.push({ term, start, end: start + term.length });
  }
  return out;
}

const TERM_FIELDS = ['terms', 'refused_terms'];
const CITATION = ['document_number', 'date', 'name'];

/** How a field of a tool is typed, for the prompt of a form. */
function fieldHint(name, field) {
  if (field.enum) return field.enum.join(', ');
  if (TERM_FIELDS.includes(name)) return 'separate the terms with semicolons; a comma stays inside a term';
  if (field.type === 'array' && field.items?.type === 'object')
    return 'one per line or semicolon: number | date | name';
  if (field.type === 'array') return 'separate with commas';
  if (field.type === 'integer' || field.type === 'number') {
    const { minimum: min, maximum: max } = field;
    return min !== undefined && max !== undefined ? `number from ${min} to ${max}` : 'number';
  }
  return field.type === 'boolean' ? 'yes or no' : '';
}

function number(name, field, text) {
  const n = Number(text);
  const { minimum: min = -Infinity, maximum: max = Infinity } = field;
  const whole = field.type !== 'integer' || Number.isInteger(n);
  if (!/^-?\d+(\.\d+)?$/.test(text) || !whole || n < min || n > max) {
    throw new Error(
      `${name}: write a ${fieldHint(name, field)}${field.type === 'integer' ? ', without decimals' : ''}.`,
    );
  }
  return n;
}

/** Typed text -> the value the tool expects; undefined when the field is empty. Throws a message for the person. */
function readField(name, field, typed) {
  const text = String(typed ?? '').trim();
  if (!text) return undefined;
  if (field.type === 'boolean') {
    if (/^(yes|true|1)$/i.test(text)) return true;
    if (/^(no|false|0)$/i.test(text)) return false;
    throw new Error(`${name}: write yes or no.`);
  }
  if (field.type === 'integer' || field.type === 'number') return number(name, field, text);
  if (field.type === 'array') {
    let items;
    if (TERM_FIELDS.includes(name)) items = splitTerms(text).map((t) => t.term);
    else {
      const object = field.items?.type === 'object';
      items = text
        .split(object || /[;\n]/.test(text) ? /[;\r\n]+/ : ',')
        .map((x) => x.trim())
        .filter(Boolean)
        .map((x) => {
          if (!object) return readField(name, field.items || {}, x);
          const parts = x.split('|').map((part) => part.trim());
          return Object.fromEntries(CITATION.map((key, i) => [key, parts[i]]).filter(([, value]) => value));
        });
    }
    if (items.length > (field.maxItems || Infinity)) throw new Error(`${name}: at most ${field.maxItems} at a time.`);
    return items.length ? items : undefined;
  }
  if (field.enum) {
    const hit = field.enum.find((x) => String(x).toLowerCase() === text.toLowerCase());
    if (hit === undefined) throw new Error(`${name}: choose one of ${field.enum.join(', ')}.`);
    return hit;
  }
  if (text.length > (field.maxLength || Infinity)) throw new Error(`${name}: at most ${field.maxLength} characters.`);
  return text;
}

export { NOTE, answerText, registerText, toMarkdown, niceTerm, splitTerms, localToday, fieldHint, readField };
