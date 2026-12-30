import { listAccounts } from "../lib/api";

/** The connected accounts, and the time zone the user's times are in. */
export default async function tool() {
  return {
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    now: new Date().toISOString(),
    accounts: await listAccounts(),
  };
}
