import { call } from "../lib";

/** List browser extensions installed in one Ardia profile. */
export default async function tool(input: {
  /** Profile id from list-profiles; default profile if omitted */
  profile?: string;
}) {
  const e = await call<{ id: string; name: string; version: string; enabled: boolean; pinned: boolean }[]>(
    "extensions.list",
    { profile: input.profile ?? "default" },
  );
  return e.map(({ id, name, version, enabled, pinned }) => ({ id, name, version, enabled, pinned }));
}
