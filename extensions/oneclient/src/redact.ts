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
const VALUE = String.raw`("(?:\\.|[^"\\\r\n])*"?|\\+"[^"\\\r\n]*|'[^'\r\n]*|[^\s"',;&}\])]+)`;
const HEADERS = /((?:authorization|cookie)\\*["']?[ \t]*(?:[:=]|->)[ \t]*)[^\r\n]+/gi;
const BEARER = /(\bbearer[ \t]+)[^\s"',;\])}\\]+/gi;
const KEYS = new RegExp(
  String.raw`((?:token|secret|password|passwd|api[_-]?key)s?\\*["']?[ \t]*(?:[:=]|->)[ \t]*|[?&](?:[\w-]*[-_])?(?:code|key|sig|signature|credential)=|--[\w-]*(?:token|secret|password|passwd|pass|api[_-]?key)[ \t]+)${VALUE}`,
  "gi",
);
const LOGIN = /(:\/\/)[^\s/@"']+@/g;
const USERNAME = /(--username['"]?[\s,=]+['"]?)([^\s,[\]'"]+)/g;
const PLAYER_ID = /--uuid['"]?[\s,=]+['"]?([0-9a-f-]{32,36})/gi;
const HOME_FOLDER = /([\\/](?:Users|home)[\\/]+)(?:[^\\/:"'<>|\r\n]{1,64}(?=[\\/])|[^\\/\s:"'<>|]+)/gi;

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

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
  let safe = text
    .replace(HEADERS, `$1${HIDDEN}`)
    .replace(BEARER, `$1${HIDDEN}`)
    .replace(KEYS, `$1${HIDDEN}`)
    .replace(LOGIN, `$1${HIDDEN}@`)
    .replace(SECRETS, (_, ...groups) => groups.slice(0, 4).join("") + HIDDEN);
  if (!show.name) safe = safe.replace(USERNAME, `$1${HIDDEN}`);
  if (!show.computer) safe = safe.replace(HOME_FOLDER, `$1${HIDDEN}`);
  return personal.length ? safe.replace(new RegExp(personal.join("|"), "gi"), HIDDEN) : safe;
}
