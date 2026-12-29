import { LocalStorage } from "@raycast/api";
export type TV = {
  ip: string;
  name: string;
  fingerprint: string;
  token: string;
};
export async function devices(): Promise<TV[]> {
  return JSON.parse((await LocalStorage.getItem<string>("tvs")) ?? "[]");
}
export async function select(tv: TV, forget = false) {
  const rest = (await devices()).filter((t) => t.ip !== tv.ip);
  await LocalStorage.setItem(
    "tvs",
    JSON.stringify(forget ? rest : [tv, ...rest]),
  );
}
export async function rename(ip: string, name: string) {
  const list = await devices();
  await LocalStorage.setItem(
    "tvs",
    JSON.stringify(list.map((tv) => (tv.ip === ip ? { ...tv, name } : tv))),
  );
}
export function activeName(list: TV[]) {
  const [tv] = list;
  if (!tv) return "Samsung TV";
  return list.slice(1).some((t) => t.name === tv.name)
    ? tv.name + " · " + tv.ip
    : tv.name;
}
