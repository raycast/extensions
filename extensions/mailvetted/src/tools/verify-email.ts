import { spentFor, usingTestKey, verifyEmail } from "../lib/api";
import { extractEmail } from "../lib/email";
import { saveResult } from "../lib/history";
import { STATES, reasonText, stateOf, yesNo } from "../lib/labels";

type Input = {
  /**
   * The email address to verify, for example "jane@example.com".
   * One address only; this tool does not accept lists.
   */
  email: string;
};

/** Returns what Mailvetted reported, with reason codes in plain words. */
export default async function verifyEmailTool(input: Input) {
  const email = extractEmail(input.email);
  if (!email) {
    throw new Error(
      `"${input.email}" is not an email address, so it was not sent to Mailvetted and no credit was spent.`,
    );
  }
  const result = await verifyEmail(email);
  // The credit is spent either way; a history write failing must not hide the result.
  await saveResult(result).catch(() => undefined);
  const state = stateOf(result.state);
  return {
    email: result.email,
    state,
    stateLabel: STATES[state].label,
    reason: reasonText(result.reason),
    reasonCode: result.reason,
    score: result.score ?? 0,
    didYouMean: result.did_you_mean ?? undefined,
    domain: result.domain ?? undefined,
    mailProvider: result.smtp_provider ?? undefined,
    mxRecord: result.mx_record ?? undefined,
    signals: {
      catchAllDomain: yesNo(result.accept_all),
      disposable: yesNo(result.disposable),
      roleAddress: yesNo(result.role),
      freeProvider: yesNo(result.free),
    },
    creditsSpent: spentFor(result),
    testKey: usingTestKey(),
  };
}
