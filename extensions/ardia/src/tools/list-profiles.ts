import { call } from "../lib";

/** List Ardia profiles with ids, names and which one is the default. */
export default async function tool() {
  const p = await call<{ id: string; name: string; default?: boolean }[]>("profiles.list");
  return p.map(({ id, name, default: d }) => ({ id, name, default: !!d }));
}
