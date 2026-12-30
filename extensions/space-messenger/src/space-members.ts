import { isAccountPerson } from "./presentation";
import type { Membership, Person, WebexClient } from "./webex";

export async function findOtherMember(
  webex: WebexClient,
  roomId: string,
  account: Person,
  signal: AbortSignal,
): Promise<Membership | null | undefined> {
  const pages = new Set<string>();
  let next: string | undefined;
  let foundAccount = false;
  do {
    const page = await webex.listMemberships(roomId, signal, next);
    for (const member of page.items) {
      const { personId, personEmail } = member;
      if (!personId && !personEmail) continue;
      if (!isAccountPerson(account, { id: personId, emails: personEmail ? [personEmail] : undefined })) return member;
      foundAccount = true;
    }
    next = page.next;
    if (next && pages.has(next)) throw new Error("Webex returned a repeated membership page.");
    if (next) pages.add(next);
  } while (next);
  return foundAccount ? null : undefined;
}
