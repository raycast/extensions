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
