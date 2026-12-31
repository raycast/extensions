import { hostname, userInfo } from "node:os";

export interface Account {
  name: string;
  id: string;
  isDefault: boolean;
}

export interface Show {
  name?: boolean;
  computer?: boolean;
}

const HIDDEN = "[censored]";
const NEXT = String.raw`\\{0,8}["']?[\s,=]+\\{0,8}["']?`;
const SECRETS = new RegExp(
  String.raw`(--(?:access_?[tT]oken|session(?:_?[iI]d)?|uuid|xuid|clientId)${NEXT})[^\s,[\]'"\\]+|(\(Session ID is )[^)\s]+|(token:)[^:\s]+|(Setting user: [^,\s]+, )\S+|(XBL3\.0 x=)[^\s"'\\]+|(\/webhooks\/\d+\/)[\w-]+`,
  "g",
);
const TOKENS =
  /eyJ[\w-]+\.[\w-]+\.[\w-]*|\b(?:(?:gh[opsur]|github_pat|mr[ap])_\w{16,}|sk-[\w-]{20,}|xox[a-z]-[\w-]{10,}|AIza[\w-]{35}|AKIA[A-Z\d]{16}|[MNO][\w-]{23,27}\.[\w-]{6}\.[\w-]{27,})|\$2[aby]\$\d\d\$[\w./]{20,}/g;
const EMAIL = /(?<![\w.+-])[\w.+-]{1,64}@(?:[a-z][\w-]{0,62}\.){1,5}[a-z]{2,24}(?![\w.-])/gi;
const ADDRESS =
  /(\/|Connecting to )(?!127\.0\.0\.1)(?:(?:\d{1,3}\.){3}\d{1,3}|\[[\da-f]{0,4}:[\da-f:.]{1,45}(?:%\w{1,16})?\])(?=:\d|, \d)/gi;
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g;
const HEADERS = /((?:authorization|cookie|x-[\w-]{0,40}(?:key|token|secret))\\*["']?[ \t]*(?:[:=]|->)[ \t]*)[^\r\n]+/gi;
const BEARER = /(\bbearer[ \t]+\\*["']?)[^\s"',;\])}\\]+/gi;
const KEY = "(?:api|private|access|secret|encryption|signing|license|master|webhook|auth|session)[_-]?key";
const NAMES = String.raw`(?:token|secret|password|passwd|pwd|authorization|cookie|credential|jwt|passphrase|proxy[_-]?pass|xuid|${KEY}|session[_-]?id|rpsticket|(?:device|user|auth)[_-]?code|x-(?:amz|goog)-[\w-]{1,40})s?`;
const GAP = String.raw`(?:\s|\\{1,8}[nrt]|%(?:25)*(?:20|0A|0D|09))*`;
const QUOTE = String.raw`(?:\\{0,8}["']|\\{1,8}u0022|%(?:25)*22)`;
const COLON = String.raw`(?::|\\{1,8}u003a|%(?:25)*3A)`;
const QUOTED = `${QUOTE}${GAP}${COLON}${GAP}`;
const EQUALS = String.raw`(?:=|%(?:25)*3D|\\{1,8}u003d)`;
const IS = String.raw`(?:${QUOTED}|\\*["']?[ \t]*(?::|->|%(?:25)*3A|${EQUALS})[ \t]*)`;
const PARAMETER = String.raw`(?:[?&](?:amp;)?|%(?:25)*(?:26|3F)|\\{1,8}u0026)[\w-]{0,40}(?:code|key|sig|signature|credential|auth|jwt|hm|pass|session|verifier)${EQUALS}`;
const FLAG = String.raw`--[\w-]{0,40}(?:token|secret|password|passwd|pass|passphrase|${KEY})`;
const VALUE = String.raw`([[{][^\]}\r\n]*[\]}]?|"(?:\\.|[^"\\\r\n])*"?|\\+"[^"\\\r\n]*|'[^'\r\n]*'?|[^\s"',;&}\])]+)`;
const KEYS = new RegExp(
  `(${NAMES}${IS}|["']session${QUOTED}|${PARAMETER}|${FLAG}(?:,?[ \\t]+|\\\\{0,8}["'][ \\t]*,[ \\t]*(?=\\\\{0,8}["'])))${VALUE}`,
  "gi",
);
const NEXT_LINES = String.raw`((?:(?:\r?\n[ \t]*){1,4}-[ \t]+\S[^\r\n]*)+|(?:\r?\n[ \t]*){1,4}(?:(?:bearer|basic)[ \t]+)?[^\s[\]{}]+(?=[ \t]*(?:\r?\n|$)))`;
const BELOW = new RegExp(
  String.raw`(${NAMES}["']?[ \t]{0,8}[:=][ \t]{0,8}(?:[|>][-+]?)?|${FLAG}|\b(?:bearer|basic))[ \t]{0,8}${NEXT_LINES}`,
  "gi",
);
const GROUPS = new RegExp(
  String.raw`${NAMES}(?:${QUOTED}(?=[[{])|[ \t]{0,8}[:=][ \t]{0,8}(?=[[{][ \t]*\r?\n\s*["']))`,
  "gi",
);
const NEXT_ENTRY = /\r?\n(?=(?!null|true|false)[a-z]|\[?\d{1,4}[:-]\d\d|[ \t]+at )/gi;
const LOGIN = /(:(?:\\{0,8}\/){2}|%(?:25)*3A%(?:25)*2F%(?:25)*2F)(?:[^\s/@"'%]|%(?!(?:25)*(?:40|2F)))+(@|%(?:25)*40)/gi;
const USERNAME = new RegExp(String.raw`(--username${NEXT})([^\s,[\]'"\\]+)`, "g");
const PLAYER_ID = new RegExp(String.raw`--uuid${NEXT}([0-9a-f-]{32,36})`, "gi");
const JOINED = /UUID of player (\S+) is ([0-9a-f-]{32,36})/g;
const HOME_FOLDER = /([\\/](?:Users|home)[\\/]+)(?:[^\\/:"'<>|\r\n]{1,64}(?=[\\/])|[^\\/\s:"'<>|]+)/gi;

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function hideGroups(text: string) {
  let safe = "";
  let done = 0;
  let limit = -1;
  for (const match of text.matchAll(GROUPS)) {
    const start = match.index + match[0].length;
    if (start < done) continue;
    if (start > limit) {
      NEXT_ENTRY.lastIndex = start;
      limit = NEXT_ENTRY.exec(text)?.index ?? text.length;
    }
    const group = text.slice(start, limit);
    const parts = /"(?:\\.|[^"\\])*"?|[[{]|[\]}]|[^"[\]{}]+/gy;
    let depth = 0;
    let end = 0;
    do {
      const [part] = parts.exec(group) ?? [];
      if (!part) break;
      if (/^[[{]/.test(part)) depth++;
      if (/^[\]}]/.test(part)) depth--;
      end = parts.lastIndex;
    } while (depth);
    safe += text.slice(done, start) + HIDDEN;
    done = start + end;
  }
  return safe + text.slice(done);
}

export function redact(
  text: string,
  accounts: Pick<Account, "name" | "id">[],
  show: Show = {},
  computer = [userInfo().username, hostname()],
  log = text,
) {
  const whole = (name: string) => String.raw`(?:(?<!\w)|(?<=\\[nrt]|§.|%[\da-f]{2}))${escape(name)}(?!\w)`;
  const names = new Set([
    ...accounts.map((a) => a.name),
    ...[...log.matchAll(/Setting user: (?:§.)*([^,\s§]+)/g)].map((m) => m[1]),
    ...[...log.matchAll(USERNAME)].map((m) => m[2]),
  ]);
  names.delete("");
  names.delete("null");
  const ids = new Set([
    ...accounts.map((a) => a.id),
    ...[...log.matchAll(PLAYER_ID)].map((m) => m[1]),
    ...[...log.matchAll(JOINED)].filter((m) => names.has(m[1])).map((m) => m[2]),
  ]);
  const personal = [
    ...[...ids].map((id) => id.replaceAll("-", "").replace(/^(.{8})(.{4})(.{4})(.{4})(?=.)/, "$1-?$2-?$3-?$4-?")),
    ...(show.name ? [] : [...names].map((name) => (name.length > 4 ? escape(name) : whole(name)))),
    ...(show.computer ? [] : computer.flatMap((name) => [name, name.split(".")[0]].filter(Boolean).map(whole))),
  ].sort((a, b) => b.length - a.length);
  let safe = hideGroups(text.replace(PRIVATE_KEY, HIDDEN))
    .replace(BELOW, `$1\n${HIDDEN}`)
    .replace(KEYS, `$1${HIDDEN}`)
    .replace(HEADERS, `$1${HIDDEN}`)
    .replace(BEARER, `$1${HIDDEN}`)
    .replace(LOGIN, `$1${HIDDEN}$2`)
    .replace(SECRETS, (_, ...groups) => groups.slice(0, 6).join("") + HIDDEN)
    .replace(TOKENS, HIDDEN)
    .replace(EMAIL, HIDDEN)
    .replace(ADDRESS, `$1${HIDDEN}`);
  if (!show.name) safe = safe.replace(USERNAME, `$1${HIDDEN}`);
  safe = safe.replace(new RegExp([escape(HIDDEN), ...personal].join("|"), "gi"), HIDDEN);
  return show.computer ? safe : safe.replace(HOME_FOLDER, `$1${HIDDEN}`);
}
