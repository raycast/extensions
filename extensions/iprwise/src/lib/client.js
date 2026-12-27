// Written by araclar/build_ide.py from the VS Code extension. Change it there.

// The way to each of the 36 tools: 8 have a public lookup and need no account, the others go through the REST bridge
// with the user's API key. Shared with the Raycast extension, like core.js.

import { splitTerms } from './core';
import TOOLS from './tools.json';

// Fixed on purpose: a setting would let the files of an opened project send the user's API key elsewhere.
const SITE = 'https://www.iprwise.com';
const SECONDS = 25;

class KeyNeeded extends Error {
  constructor(message = 'This tool needs an IPRwise API key.') {
    super(`${message} Create one with a free account at ${SITE}/ai`);
    this.name = 'KeyNeeded';
  }
}

async function request(url, init, fetchImpl) {
  let res;
  try {
    res = await fetchImpl(url, {
      ...init,
      // The key must not follow a redirect to another address.
      redirect: 'error',
      headers: { Accept: 'application/json', ...init.headers },
      signal: AbortSignal.timeout(SECONDS * 1000),
    });
  } catch (err) {
    throw new Error(
      err.name === 'TimeoutError'
        ? `No answer from iprwise.com within ${SECONDS} seconds. Try again later.`
        : 'No connection to iprwise.com. Check your internet connection.',
      { cause: err },
    );
  }
  const data = await res.json().catch(() => null);
  if (res.ok) {
    // An answer that broke off must not be read as "nothing on record".
    if (data?.ok === true) return data;
    throw new Error('The answer of iprwise.com could not be read. Try again.');
  }
  if (res.status === 401) throw new KeyNeeded('IPRwise did not accept the API key.');
  const message = data?.message || data?.error_description || data?.error || '';
  // A bare code such as server_error says nothing to a person.
  throw new Error(/\s/.test(message) ? message : `iprwise.com answered HTTP ${res.status}. Try again later.`);
}

/** A public lookup. */
function lookup(type, params, fetchImpl = fetch) {
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== ''));
  return request(`${SITE}/api/ext/lookup/${type}?${query}`, {}, fetchImpl);
}

async function callTool(name, input, key, fetchImpl = fetch) {
  if (!key) throw new KeyNeeded();
  const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  const data = await request(
    `${SITE}/api/mcp/tools/${name}`,
    { method: 'POST', headers, body: JSON.stringify(input) },
    fetchImpl,
  );
  return { type: 'tool', tool: name, text: String(data.text || '') };
}

/** Number of tools the key opens. Throws KeyNeeded for a wrong key, another error when it could not be checked. */
const checkKey = async (key, fetchImpl = fetch) =>
  (await request(`${SITE}/api/mcp/tools`, { headers: { Authorization: `Bearer ${key}` } }, fetchImpl)).count;

/* ------------------------------------------------- answers with a last day */

const DATE_TYPES = { wipo_notification: 'wipo', office_letter: 'office' };
const isoDay = (s) => {
  const [, y, m, d] = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(String(s || '').trim()) || [];
  return y ? `${y}-${m}-${d}` : '';
};
const earliest = (items, day) => items.filter((x) => x && x[day]).sort((a, b) => a[day].localeCompare(b[day]))[0];

/** One answer out of two ways of counting: each kind of period keeps its earlier day. */
function merge([a, b]) {
  const first = earliest([a, b], 'dueDate');
  if (!first) return { ...a, dateTypeUnknown: true };
  const sure = (x, y, day) => x && y && x[day] === y[day] && x.precision === y.precision;
  const pick = (key, day) => {
    const hit = earliest([a[key], b[key]], day);
    return hit ? { ...hit, precision: sure(a[key], b[key], day) ? hit.precision : 'earliest' } : first[key];
  };
  return {
    ...first,
    precision: sure(a, b, 'dueDate') ? first.precision : 'earliest',
    opposition: pick('opposition', 'dueDate'),
    localHolder: pick('localHolder', 'finalDate'),
    dateTypeUnknown: true,
  };
}

/**
 * The type of the start date and the basis of a Madrid refusal change the last day, so neither is assumed: an unknown
 * date type is counted both ways, an unknown basis brings the shorter periods with it (see otherPeriods in core.js).
 */
async function askDeadline(get, { office, event, start_date, months, start_date_type, refusal_basis }) {
  const params = { office, event, start_date, months };
  if (event !== 'madrid_ref_2') return get('deadline', params);
  const basis = refusal_basis === 'opposition' ? 'opposition' : 'ex_officio';
  const ask = (date_type) => get('deadline', { ...params, date_type, basis });
  const type = DATE_TYPES[start_date_type];
  const answer = type ? await ask(type) : merge(await Promise.all([ask('wipo'), ask('office')]));
  return { ...answer, event };
}

/** The periods next to the main one, as the pack of the site names them (see otherPeriods in core.js). */
function shorterPeriods(d) {
  const o = d?.otherBasis;
  if (!o) return null;
  const precision = (x) => (d.latestDate ? 'earliest' : x.estimated ? 'estimated' : undefined);
  return {
    dueDate: d.finalDate,
    precision: precision(d),
    opposition: { ...o, dueDate: o.finalDate, ruleText: o.ruleTexts?.en, precision: precision(o) },
    // Already the main period when the register shows a holder in the country of the office.
    localHolder: d.localHolder?.applied ? null : d.localHolder,
  };
}

/** The register shows a holder in the country of the office: the shorter period is the only one, for any date. */
function forLocalHolder(d) {
  const h = d.localHolder;
  if (!h?.finalDate) return d;
  const own = { finalDate: h.finalDate, period: { ...d.period, n: h.n, unit: h.unit } };
  const sameRule = d.otherBasis?.finalDate === d.finalDate;
  return {
    ...d,
    ...own,
    localHolder: { ...h, applied: true },
    otherBasis: sameRule ? { ...d.otherBasis, ...own } : d.otherBasis,
    // These belong to the longer period.
    rawDate: null,
    extended: false,
    skippedDays: [],
    halfDay: null,
    makeupDay: null,
  };
}

/** "IR 1 784 512" and "1.784.512" are registration numbers too. Anything else stays as it was typed. */
function registrationNumber(text) {
  const bare = text.trim().replace(/^(?:IRN?|ROM)?[\s.:#-]*(?=\d)/i, '');
  const isNumber = /^(?:\d{3,10}|\d{1,3}(?:[\s.,]\d{3})+)[a-z]?$/i.test(bare);
  return isNumber ? bare.replace(/[\s.,]/g, '').toUpperCase() : text;
}

async function askRefusal(get, { irn, office, notification_date, refused_terms, target_language }) {
  const typed = isoDay(notification_date);
  if (notification_date && !typed) throw new Error('Write the notification date as YYYY-MM-DD.');
  const terms = splitTerms([].concat(refused_terms || []).join(';')).map((t) => t.term);
  if (terms.length > 20) throw new Error('Check up to 20 refused terms at a time.');
  const goods = { refused_terms: terms.join(';'), lang: target_language };
  let pack = await get(
    'refusal-pack',
    irn ? { irn, office, ...goods } : { office, notification_date: typed, ...goods },
  );
  const status = pack.refusalStatus?.status || 'none';
  const recorded = isoDay(pack.refusalStatus?.refusalDate);
  // The days to count from: the refusal on record, the date the person typed, or both when they differ.
  let counts = [{ notified: recorded || typed, deadline: pack.deadline }];
  const differs = irn && typed && typed !== recorded;
  if (differs) {
    if (!office) throw new Error('Name the refusing office too, for example US. The period depends on it.');
    // Never in one count: the letter of a newer refusal would be used for an older one, and the day would come out
    // months late.
    const byDate = (await get('refusal-pack', { office: pack.officeCode, notification_date: typed })).deadline;
    const deadline = pack.deadline?.localHolder?.applied ? forLocalHolder(byDate) : byDate;
    counts = [{ notified: typed, deadline }, ...(status !== 'closed' && pack.deadline?.finalDate ? counts : [])];
    pack = { ...pack, refusalStatus: null, deadline };
  }
  const [main, onRecord] = counts;
  const found = counts.map((c) => shorterPeriods(c.deadline));
  let periods = null;
  if (found.every(Boolean)) periods = found.length > 1 ? merge(found) : found[0];
  return {
    type: 'refusal',
    pack,
    periods,
    register: onRecord && {
      finalDate: onRecord.deadline.finalDate,
      notified: recorded,
      gazette: Boolean(onRecord.deadline.latestDate),
    },
    notified: main.notified,
    typed,
    byRecord: Boolean(irn) && !typed,
    // What the register shows for this office when the days above come from a typed date.
    status: differs ? status : undefined,
  };
}

/* --------------------------------------------------------------- the tools */

async function askNice(get, { terms }) {
  const list = splitTerms([].concat(terms).join(';')).map((t) => t.term);
  if (!list.length) throw new Error('Write at least one term.');
  if (list.length > 200) throw new Error('Check up to 200 terms at a time.');
  // In parts, because the terms travel in the address of the request.
  const parts = [[]];
  for (const term of list) {
    const last = parts[parts.length - 1];
    if (last.length === 40 || encodeURIComponent([...last, term].join(';')).length > 6000) parts.push([term]);
    else last.push(term);
  }
  const answers = [];
  for (const part of parts.filter((p) => p.length)) answers.push(await get('nice2027', { terms: part.join(';') }));
  return { ...answers[0], terms: answers.flatMap((a) => a.terms) };
}

const inputs = (...names) => Object.fromEntries(names.map((name) => [name, () => true]));

/** Tools with a public lookup. `takes` lists the inputs it understands; other inputs need the REST bridge. */
const OPEN = {
  country_ip_facts: { takes: inputs('country'), ask: (get, a) => get('country', { q: a.country }) },
  find_attorneys: {
    takes: { ...inputs('country', 'practice'), limit: (n) => n <= 10 },
    ask: (get, a) => get('attorneys', a),
  },
  ip_deadline: { ask: askDeadline },
  ip_invoice_ledes_audit: {
    // Without the references of the client: they do not belong in the address of a request, the bridge takes them.
    takes: inputs(
      'office',
      'classes',
      'billed_official_fee',
      'tariff_option',
      'professional_fee',
      'disbursements',
      'currency',
      'invoice_date',
    ),
    ask: async (get, a) => ({ ...(await get('invoice-audit', a)), type: 'tool' }),
  },
  madrid_mark: {
    takes: { ...inputs('irn', 'query'), limit: (n) => n <= 10 },
    ask: (get, a) => get('madrid', { q: a.irn || registrationNumber(a.query) }),
  },
  madrid_refusal_pack: { ask: askRefusal },
  nice_2027_check: { ask: askNice },
  official_fees: {
    takes: inputs('offices', 'classes', 'madrid', 'color_mark'),
    // The lookup always gives the Madrid total. It is left out for those who said that they do not want it.
    ask: async (get, a) => {
      const answer = await get('fees', {
        offices: [].concat(a.offices).join(','),
        classes: a.classes,
        color: a.color_mark,
      });
      return a.madrid === false ? { ...answer, madridQuote: null } : answer;
    },
  },
};

/** Runs one of the 36 tools and gives an answer for answerText in core.js. */
async function runTool(name, args, { key, fetchImpl } = {}) {
  if (!TOOLS.some((t) => t.name === name)) throw new Error(`There is no IPRwise tool called ${name}.`);
  const input = Object.fromEntries(
    Object.entries(args || {}).filter(([, v]) => v !== undefined && v !== null && v !== '' && v.length !== 0),
  );
  if (input.irn) input.irn = registrationNumber(String(input.irn));
  const open = OPEN[name];
  const closed = open?.takes ? Object.keys(input).filter((k) => !open.takes[k]?.(input[k])) : [];
  if (open && !closed.length) return open.ask((type, params) => lookup(type, params, fetchImpl), input);
  if (open && !key) {
    throw new KeyNeeded(`An IPRwise API key is needed for ${closed.join(', ').replace(/_/g, ' ')}.`);
  }
  return callTool(name, input, key, fetchImpl);
}

export { SITE, TOOLS, OPEN, KeyNeeded, checkKey, runTool };
