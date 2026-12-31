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
const SECRETS =
  /(--(?:accessToken|session(?:Id)?|uuid|xuid|clientId)['"]?[\s,=]+['"]?)[^\s,[\]'"]+|(\(Session ID is )[^)\s]+|(token:)[^:\s]+|(Setting user: [^,\s]+, )\S+|eyJ[\w-]+\.[\w-]+\.[\w-]*|\b(?:gh[opsur]|github_pat|mr[ap])_\w{16,}/g;
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g;
const HEADERS = /((?:authorization|cookie|x-[\w-]{0,40}(?:key|token|secret))\\*["']?[ \t]*(?:[:=]|->)[ \t]*)[^\r\n]+/gi;
const BEARER = /(\bbearer[ \t]+)[^\s"',;\])}\\]+/gi;
const NAMES = String.raw`(?:token|secret|password|passwd|pwd|authorization|cookie|credential|jwt|(?:api|private)[_-]?key|session[_-]?id|rpsticket|(?:device|user|auth)[_-]?code|x-(?:amz|goog)-[\w-]{1,40})s?`;
const GAP = String.raw`(?:\s|\\{1,8}[nrt]|%(?:25)*(?:20|0A|0D|09))*`;
const QUOTE = String.raw`(?:\\{0,8}["']|\\{1,8}u0022|%(?:25)*22)`;
const COLON = String.raw`(?::|\\{1,8}u003a|%(?:25)*3A)`;
const QUOTED = `${QUOTE}${GAP}${COLON}${GAP}`;
const EQUALS = String.raw`(?:=|%(?:25)*3D|\\{1,8}u003d)`;
const IS = String.raw`(?:${QUOTED}|\\*["']?[ \t]*(?::|->|%(?:25)*3A|${EQUALS})[ \t]*)`;
const PARAMETER = String.raw`(?:[?&](?:amp;)?|%(?:25)*(?:26|3F)|\\{1,8}u0026)[\w-]{0,40}(?:code|key|sig|signature|credential|auth|jwt|hm|pass|session|verifier)${EQUALS}`;
const FLAG = String.raw`--[\w-]{0,40}(?:token|secret|password|passwd|pass|api[_-]?key)`;
const VALUE = String.raw`([[{][^\]}\r\n]*[\]}]?|"(?:\\.|[^"\\\r\n])*"?|\\+"[^"\\\r\n]*|'[^'\r\n]*'?|[^\s"',;&}\])]+)`;
const KEYS = new RegExp(`(${NAMES}${IS}|["']session${QUOTED}|${PARAMETER}|${FLAG}[ \\t]+)${VALUE}`, "gi");
const NEXT_LINES = String.raw`((?:\r?\n[ \t]*-[ \t]+\S+)+|\r?\n[ \t]*[^\s[\]{}]+(?=[ \t]*(?:\r?\n|$)))`;
const BELOW = new RegExp(
  String.raw`(${NAMES}["']?[ \t]{0,8}[:=][ \t]{0,8}(?:[|>][-+]?)?|${FLAG}|\b(?:bearer|basic))[ \t]{0,8}${NEXT_LINES}`,
  "gi",
);
const GROUPS = new RegExp(
  String.raw`${NAMES}(?:${QUOTED}(?=[[{])|[ \t]{0,8}[:=][ \t]{0,8}(?=[[{][ \t]*\r?\n\s*["']))`,
  "gi",
);
const NEXT_ENTRY = /\r?\n(?=(?!null|true|false)[a-z]|\[?\d{1,4}[:-]\d\d|[ \t]+at )/gi;
const LOGIN = /(:\/\/|%(?:25)*3A%(?:25)*2F%(?:25)*2F)(?:[^\s/@"'%]|%(?!(?:25)*(?:40|2F)))+(@|%(?:25)*40)/gi;
const USERNAME = /(--username['"]?[\s,=]+['"]?)([^\s,[\]'"]+)/g;
const PLAYER_ID = /--uuid['"]?[\s,=]+['"]?([0-9a-f-]{32,36})/gi;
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
) {
  const whole = (name: string) => String.raw`(?:(?<!\w)|(?<=\\[nrt]|§.|%[\da-f]{2}))${escape(name)}(?!\w)`;
  const names = [
    ...accounts.map((a) => a.name),
    ...[...text.matchAll(/Setting user: ([^,\s]+)/g)].map((m) => m[1]),
    ...[...text.matchAll(USERNAME)].map((m) => m[2]),
  ];
  const ids = [...accounts.map((a) => a.id), ...[...text.matchAll(PLAYER_ID)].map((m) => m[1])];
  const personal = [
    ...ids.flatMap((id) => [id, id.replaceAll("-", "")]),
    ...(show.name ? [] : names.filter(Boolean).map((name) => (name.length > 4 ? escape(name) : whole(name)))),
    ...(show.computer ? [] : computer.flatMap((name) => [name, name.split(".")[0]].filter(Boolean).map(whole))),
  ].sort((a, b) => b.length - a.length);
  let safe = hideGroups(text.replace(PRIVATE_KEY, HIDDEN))
    .replace(BELOW, `$1\n${HIDDEN}`)
    .replace(KEYS, `$1${HIDDEN}`)
    .replace(HEADERS, `$1${HIDDEN}`)
    .replace(BEARER, `$1${HIDDEN}`)
    .replace(LOGIN, `$1${HIDDEN}$2`)
    .replace(SECRETS, (_, ...groups) => groups.slice(0, 4).join("") + HIDDEN);
  if (!show.name) safe = safe.replace(USERNAME, `$1${HIDDEN}`);
  if (!show.computer) safe = safe.replace(HOME_FOLDER, `$1${HIDDEN}`);
  return safe.replace(new RegExp([escape(HIDDEN), ...personal].join("|"), "gi"), HIDDEN);
}
