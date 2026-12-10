import { call } from "../lib";

/** List Air Traffic Control rules, fallback, and the profiles/groups a rule can target. */
export default async function tool() {
  return call("airTraffic.rules");
}
