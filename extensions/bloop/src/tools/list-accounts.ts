import * as bloop from "../lib/bloop";

/** Lists the email accounts in Bloop: each address, its name, its provider, and how many are unread in its inbox. */
export default async function tool() {
  return (await bloop.listAccounts()).map((account) => ({
    email: account.email,
    name: account.name,
    provider: account.provider,
    unreadInInbox: account.unread_in_inbox,
  }));
}
