import { getCreditBalance } from "../lib/api";

/**
 * Read the user's ChatAcademia credits: allocated, used (including pending reservations) and available. Free. Use it when the user asks about credits or after a not-enough-credits error.
 */
export default async function tool() {
  return getCreditBalance();
}
