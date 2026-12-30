import { gatewaySettings } from "../gateway-settings";
import { loadCredits, type Credits } from "../services/credits";

/** Return team balances in USD. Show separate Gateway and Token Pass totals and flag cached readings. */
export default async function getCredits(): Promise<Credits> {
  return loadCredits(gatewaySettings(), true);
}
