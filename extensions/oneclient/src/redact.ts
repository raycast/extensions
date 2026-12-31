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
  /(--(?:accessToken|session(?:Id)?|uuid|xuid|clientId)['"]?[\s,=]+['"]?)[^\s,[\]'"]+|(\(Session ID is )[^)\s]+|(token:)[^:\s]+|(Setting user: [^,\s]+, )\S+|eyJ[\w-]+\.[\w-]+\.[\w-]*/g;
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g;
const HEADERS = /((?:authorization|cookie)\\*["']?[ \t]*(?:[:=]|->)[ \t]*)[^\r\n]+/gi;
const BEARER = /(\bbearer[ \t]+)[^\s"',;\])}\\]+/gi;
const NAMES = String.raw`(?:token|secret|password|passwd|authorization|cookie|credential|jwt|(?:api|private)[_-]?key|session[_-]?id|rpsticket|(?:device|user|auth)[_-]?code|x-(?:amz|goog)-[\w-]{1,40})s?`;
const GAP = String.raw`(?:\s|\\{1,8}[nrt]|%(?:25)*(?:20|0A|0D|09))*`;
const QUOTED = String.raw`(?:\\{0,8}["']|%(?:25)*22)${GAP}(?::|%(?:25)*3A)${GAP}`;
const EQUALS = String.raw`(?:=|%(?:25)*3D|\\{1,8}u003d)`;
const IS = String.raw`(?:${QUOTED}|\\*["']?[ \t]*(?::|->|%(?:25)*3A|${EQUALS})[ \t]*)`;
const PARAMETER = String.raw`(?:[?&](?:amp;)?|%(?:25)*(?:26|3F)|\\{1,8}u0026)[\w-]{0,40}(?:code|key|sig|signature|credential|auth|jwt|hm)${EQUALS}`;
const FLAG = String.raw`--[\w-]{0,40}(?:token|secret|password|passwd|pass|api[_-]?key)[ \t]+`;
const VALUE = String.raw`([[{][^\]}\r\n]*[\]}]?|"(?:\\.|[^"\\\r\n])*"?|\\+"[^"\\\r\n]*|'[^'\r\n]*|[^\s"',;&}\])]+)`;
const KEYS = new RegExp(`(${NAMES}${IS}|${PARAMETER}|${FLAG})${VALUE}`, "gi");
const GROUPS = new RegExp(`${NAMES}${QUOTED}(?=[[{])`, "gi");
const LOGIN = /(:\/\/)[^\s/@"']+@/g;
const USERNAME = /(--username['"]?[\s,=]+['"]?)([^\s,[\]'"]+)/g;
const PLAYER_ID = /--uuid['"]?[\s,=]+['"]?([0-9a-f-]{32,36})/gi;
const HOME_FOLDER = /([\\/](?:Users|home)[\\/]+)(?:[^\\/:"'<>|\r\n]{1,64}(?=[\\/])|[^\\/\s:"'<>|]+)/gi;

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function hideGroups(text: string) {
  let safe = "";
  let done = 0;
  for (const match of text.matchAll(GROUPS)) {
    const start = match.index + match[0].length;
    if (start < done) continue;
    const parts = /"(?:\\.|[^"\\])*"?|[[{]|[\]}]|[^"[\]{}]+/gy;
    parts.lastIndex = start;
    let depth = 0;
    let end = start;
    do {
      const [part] = parts.exec(text) ?? [];
      if (!part) break;
      if (/^[[{]/.test(part)) depth++;
      if (/^[\]}]/.test(part)) depth--;
      end = parts.lastIndex;
    } while (depth);
    safe += text.slice(done, start) + HIDDEN;
    done = end;
  }
  return safe + text.slice(done);
}

export function redact(
  text: string,
  accounts: Pick<Account, "name" | "id">[],
  show: Show = {},
  computer = [userInfo().username, hostname()],
) {
  const names = [
    ...accounts.map((a) => a.name),
    ...[...text.matchAll(/Setting user: ([^,\s]+)/g)].map((m) => m[1]),
    ...[...text.matchAll(USERNAME)].map((m) => m[2]),
  ];
  const ids = [...accounts.map((a) => a.id), ...[...text.matchAll(PLAYER_ID)].map((m) => m[1])];
  const personal = [
    ...ids.flatMap((id) => [id, id.replaceAll("-", "")]),
    ...(show.name ? [] : names.map(escape)),
    ...(show.computer ? [] : computer.map((name) => `(?<!\\w)${escape(name)}(?!\\w)`)),
  ].sort((a, b) => b.length - a.length);
  let safe = hideGroups(text.replace(PRIVATE_KEY, HIDDEN))
    .replace(KEYS, `$1${HIDDEN}`)
    .replace(HEADERS, `$1${HIDDEN}`)
    .replace(BEARER, `$1${HIDDEN}`)
    .replace(LOGIN, `$1${HIDDEN}@`)
    .replace(SECRETS, (_, ...groups) => groups.slice(0, 4).join("") + HIDDEN);
  if (!show.name) safe = safe.replace(USERNAME, `$1${HIDDEN}`);
  if (!show.computer) safe = safe.replace(HOME_FOLDER, `$1${HIDDEN}`);
  return personal.length ? safe.replace(new RegExp(personal.join("|"), "gi"), HIDDEN) : safe;
}
