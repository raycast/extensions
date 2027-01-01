import { fetchAccount } from "../lib/api";

/** Free to call: reading the balance does not spend a credit. */
export default async function getCreditsTool() {
  const account = await fetchAccount();
  return {
    credits: account.unlimited ? "unlimited" : (account.available_credits ?? account.credits ?? 0),
    testKey: account.test_key,
    creditsSpent: 0,
  };
}
