import { api } from "../lib/api";
import { readLocalNetwork } from "../lib/local-network";
import { combineVpn } from "../lib/vpn";

export default async function tool() {
  const [local, me] = await Promise.all([readLocalNetwork().catch(() => undefined), api.me().catch(() => null)]);
  return combineVpn(local, me);
}
