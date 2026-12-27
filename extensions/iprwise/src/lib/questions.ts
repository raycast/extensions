import type { Form } from '@raycast/api';
import { messageOf } from './ask';
import type { Tool } from './client';
import { type Field, fieldHint, localToday, readField } from './core';

type Choice = [value: string, title: string];
type Values = Form.Values;

/** One field of a form. */
export interface Question {
  id: string;
  title: string;
  info?: string;
  placeholder: string;
  /** Chosen from a list. The first choice is preselected; an empty value means that nothing was chosen. */
  choices?: (values: Values) => Choice[];
  /** Several choices at once, with the ones that are chosen at the start. */
  many?: string[];
  /** Chosen from a calendar. */
  date: boolean;
  /** Typed in a text area. */
  long: boolean;
  /** Text at the start. */
  first?: string;
  asked: (values: Values) => boolean;
  required: (values: Values) => boolean;
  field: Field;
}

const always = () => true;
const CHOOSE: Choice = ['', 'Choose…'];
const UNSURE: Choice = ['', 'I am not sure'];
const YES_NO: Choice[] = [
  ['yes', 'Yes'],
  ['no', 'No'],
];

const OFFICES: Choice[] = [
  ['USPTO', 'USPTO: United States'],
  ['EUIPO', 'EUIPO: European Union trademarks and designs'],
  ['EPO', 'EPO: European patents'],
  ['WIPO', 'WIPO: International Bureau, Geneva'],
  ['UKIPO', 'UKIPO: United Kingdom'],
  ['DPMA', 'DPMA: Germany'],
  ['TR', 'TR: Türkiye (TÜRKPATENT)'],
  ['JPO', 'JPO: Japan'],
  ['CNIPA', 'CNIPA: China'],
  ['KIPO', 'KIPO: Korea'],
  ['CIPO', 'CIPO: Canada'],
  ['IPAU', 'IPAU: Australia'],
];

const not =
  (...offices: string[]) =>
  (office: string) =>
    !offices.includes(office);
const only = (code: string) => (office: string) => office === code;

/** The periods and the offices that have them. */
const PERIODS: [...Choice, at: (office: string) => boolean][] = [
  ['paris_tm', 'Trademark or design priority, 6 months (Paris Convention)', not('EPO')],
  ['paris_pt', 'Patent priority, 12 months (Paris Convention)', not('EUIPO')],
  ['pct', 'PCT national or regional phase, period of the office', not('EUIPO', 'WIPO')],
  ['madrid_ref_2', 'Reply to a Madrid provisional refusal, period of the office', not('EPO', 'WIPO')],
  ['uspto_oa_3', 'Reply to a USPTO office action, 3 months', only('USPTO')],
  ['epo_r71_4', 'Reply to an EPO Rule 71(3) communication, 4 months', only('EPO')],
  ['tm_renewal_6', 'Late renewal of a trademark, 6 months', not('EPO')],
  ['custom', 'Another period in months', always],
];

const FEE_OFFICES = ['US', 'EM', 'GB', 'DE', 'TR', 'JP', 'CN', 'KR', 'IN', 'AU', 'CA', 'BR', 'CH'];
const COUNTRY: Record<string, string> = {
  US: 'United States',
  EM: 'European Union',
  GB: 'United Kingdom',
  DE: 'Germany',
  TR: 'Türkiye',
  JP: 'Japan',
  CN: 'China',
  KR: 'Korea',
  IN: 'India',
  AU: 'Australia',
  CA: 'Canada',
  BR: 'Brazil',
  CH: 'Switzerland',
  FR: 'France',
  IT: 'Italy',
  ES: 'Spain',
  MX: 'Mexico',
};

const words = (text: string) => text.replace(/_/g, ' ');
const withCountry = (code: string): Choice => [code, COUNTRY[code] ? `${code}: ${COUNTRY[code]}` : words(code)];
const isMadridReply = ({ event }: Values) => event === 'madrid_ref_2';

/** The questions of the commands. What is not said here comes from the server's own description of the field. */
const ASKED: Record<string, (Partial<Question> & { id: string })[]> = {
  country_ip_facts: [{ id: 'country', placeholder: 'Germany or DE' }],
  ip_deadline: [
    { id: 'office', info: undefined, choices: () => [CHOOSE, ...OFFICES] },
    {
      id: 'event',
      title: 'Period',
      info: 'The list depends on the office.',
      choices: ({ office }) => [
        CHOOSE,
        ...PERIODS.filter(([, , at]) => at(office)).map(([value, title]): Choice => [value, title]),
      ],
    },
    {
      id: 'months',
      title: 'Number of Months',
      info: undefined,
      asked: ({ event }) => event === 'custom',
      required: always,
    },
    {
      id: 'start_date',
      info: 'First filing date for priority, priority date for PCT, notification date for a reply, expiry date for a late renewal.',
    },
    // The period and its first day differ by office and by the basis of the refusal, so neither is assumed.
    {
      id: 'start_date_type',
      title: 'Which Date Is It?',
      info: 'If you are not sure, both ways are counted and the earlier day is shown.',
      asked: isMadridReply,
      choices: () => [
        UNSURE,
        ['wipo_notification', 'Date of the WIPO notification'],
        ['office_letter', 'Date on the refusal letter of the office'],
      ],
    },
    {
      id: 'refusal_basis',
      title: 'Basis of the Refusal',
      info: 'If you are not sure, the shorter periods are shown too.',
      asked: isMadridReply,
      choices: () => [
        UNSURE,
        ['ex_officio', 'Examination by the office'],
        ['opposition', 'Opposition by a third party'],
      ],
    },
  ],
  madrid_refusal_pack: [
    {
      id: 'irn',
      title: 'Registration Number',
      info: 'International registration number. Leave it empty if you only know the office and the date.',
    },
    {
      id: 'office',
      title: 'Refusing Office',
      placeholder: 'US, EM, CN or JP',
      info: 'Two-letter code. With a registration number you can leave it empty to see the newest open refusal.',
      required: ({ irn }) => !irn,
    },
    {
      id: 'notification_date',
      title: 'WIPO Notification Date',
      info: 'Leave it empty to use the date on record for the registration number.',
    },
    {
      id: 'refused_terms',
      title: 'Refused Goods or Services',
      info: 'Up to 20 terms, checked against the 2027 Nice Classification and the wording that WIPO accepts. Leave it empty to skip.',
    },
  ],
  madrid_mark: [
    {
      id: 'query',
      title: 'Number or Mark',
      placeholder: '1823456 or the first letters of a mark',
      info: 'International registration number, or the first letters of the mark.',
      required: ({ irn }) => !irn,
    },
  ],
  official_fees: [
    { id: 'offices', info: undefined, many: ['US', 'EM', 'GB'], choices: () => FEE_OFFICES.map(withCountry) },
    { id: 'classes', title: 'Number of Classes', first: '1', required: always },
    {
      id: 'color_mark',
      title: 'Mark in Color',
      info: 'Only for the Madrid total: the basic fee is higher for a mark in color.',
      choices: () => [
        ['', 'No'],
        ['yes', 'Yes'],
      ],
    },
  ],
  nice_2027_check: [
    {
      id: 'terms',
      title: 'Goods and Services',
      info: 'Up to 200 terms, in the wording of the Nice alphabetical list or a class heading.',
    },
  ],
  find_attorneys: [
    { id: 'country', placeholder: 'Japan or JP' },
    {
      id: 'practice',
      info: undefined,
      choices: () => [
        ['any', 'Trademark and patent'],
        ['trademark', 'Trademark'],
        ['patent', 'Patent'],
        ['european_patent', 'European patent'],
      ],
    },
  ],
};

function fromField(id: string, field: Field, required: boolean): Question {
  const hint = fieldHint(id, field);
  const example = /(?:for example|e\.g\.) ("[^"]+")/.exec(field.description ?? '')?.[1];
  const values = field.type === 'boolean' ? YES_NO : field.enum?.map(withCountry);
  return {
    id,
    field,
    title: words(id)
      .replace(/\b(cpc|cql|ipc|irn)\b/g, (short) => short.toUpperCase())
      .replace(/\b(?!or\b)[a-z]/g, (letter) => letter.toUpperCase()),
    info: field.description,
    placeholder:
      (hint && hint[0].toUpperCase() + hint.slice(1)) ||
      (example && `For example ${example}`) ||
      (required ? 'Required' : 'Optional'),
    choices: values && (() => [required ? CHOOSE : ['', 'Not set'], ...values]),
    date: !values && /(^|_)date(_|$)/.test(id),
    long: field.type === 'array' && /semicolon/.test(hint),
    asked: always,
    required: () => required,
  };
}

/** The questions of a command, or all fields of the tool. */
export function questionsFor({ name, inputSchema: { properties = {}, required = [] } }: Tool, all: boolean) {
  const own = ASKED[name] ?? [];
  const others = new Set([...required, ...Object.keys(properties)]);
  for (const { id } of own) others.delete(id);
  return [...own, ...(all ? [...others].map((id) => ({ id })) : [])].map((question): Question => ({
    ...fromField(question.id, properties[question.id], required.includes(question.id)),
    ...question,
  }));
}

/** Values at the start, and after each change: a choice that the list does not offer any more falls back to the first. */
export function settle(questions: Question[], values: Values) {
  const next: Values = { ...values };
  for (const { id, choices, many, date, first = '' } of questions) {
    if (many) next[id] ??= many;
    else if (choices) {
      const offered = choices(next);
      if (!offered.some(([value]) => value === next[id])) next[id] = offered[0][0];
    } else if (next[id] === undefined) next[id] = date ? null : first;
  }
  return next;
}

function read({ id, field, date, many }: Question, typed: unknown) {
  // The calendar gives midnight of the chosen day where the user is, which can be the day before in UTC.
  if (date) return typed ? localToday(new Date(typed as Date)) : undefined;
  if (many) return (typed as string[])?.length ? typed : undefined;
  return readField(id, field, typed);
}

/** What the person filled in: the input for the tool, and what is wrong with it by field. */
export function collect(questions: Question[], values: Values) {
  const input: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  for (const question of questions.filter(({ asked }) => asked(values))) {
    const { id, required } = question;
    try {
      input[id] = read(question, values[id]);
      if (input[id] === undefined && required(values)) errors[id] = 'This field is needed';
    } catch (err) {
      errors[id] = messageOf(err);
    }
  }
  return { input, errors };
}
