import { Answer, parseAnswer, SUPPORTED_SCHEMA } from "./documents";
import { FailureKind, NetfoxFailure } from "./failure";

/** Raycast's `LocalStorage`, encrypted on disk, or a stand-in. */
export type Store = {
  getItem: (key: string) => Promise<string | undefined>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

/** An answer, a failure, or a failure beside the last answer there was, whose age must be said. */
export type Outcome<Body> =
  { answer: Answer<Body>; failure: null } | { answer: Answer<Body> | null; failure: NetfoxFailure };

/** The answers that are kept. Together, so that they can be forgotten together. */
export const KEPT = { devices: "answer.devices", exposed: "answer.exposed" };
/** When they were last forgotten, in milliseconds. */
const FORGOTTEN = "answers.forgotten";
/** When Netfox last said it may not answer, in milliseconds. While this is there, no kept answer is shown. */
const REFUSED = "answers.refused";

/** While it opens, Netfox has not read its settings yet, and says that it does not allow anything. */
const OPENING = 2000;
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, OPENING));

/**
 * Asks, and forgets every kept answer once Netfox says it may not answer, or is gone: whoever turns
 * the switch off takes back what was read before too. Every question goes through here, the menu
 * bar's among them, so it does not wait for the person to open a command.
 *
 * The first refusal may be a Netfox that is opening: it only hides the kept answers, at once, since
 * the command can be closed before the second, which deletes them. An allowed answer shows them again.
 */
export async function askOrForget<Body>(
  ask: () => Promise<Answer<Body>>,
  store: Store,
  wait = pause,
): Promise<Answer<Body>> {
  const isKind = (error: unknown, kind: FailureKind) => error instanceof NetfoxFailure && error.kind === kind;
  const askNow = async () => {
    const askedAt = Date.now();
    const answer = await ask();
    // an answer is still an answer when the mark cannot be read
    await unhide(askedAt, store).catch(() => undefined);
    return answer;
  };
  try {
    return await askNow().catch(async (error) => {
      if (!isKind(error, "notAllowed")) throw error;
      // what cannot be marked as hidden cannot wait for the second refusal
      if (!(await stamp(REFUSED, store))) await forget(store);
      await wait();
      return askNow();
    });
  } catch (error) {
    if (isKind(error, "notAllowed") || isKind(error, "missing")) {
      // the time first, then the answers: `keep` relies on this order
      await stamp(FORGOTTEN, store);
      await forget(store);
    }
    throw error;
  }
}

/** Whether the time could be written: on a full disk it is not, while deleting needs no room. */
const stamp = (key: string, store: Store) =>
  store.setItem(key, String(Date.now())).then(
    () => true,
    () => false,
  );
const forget = (store: Store) => Promise.allSettled(Object.values(KEPT).map((key) => store.removeItem(key)));

/** Not for an answer asked for before the refusal: a slow one says nothing of the switch since. */
async function unhide(askedAt: number, store: Store) {
  const refusedAt = await store.getItem(REFUSED);
  if (refusedAt && Number(refusedAt) < askedAt) await store.removeItem(REFUSED);
}

/**
 * Keeps an answer, unless the answers were forgotten since it was asked for: a slow one that was
 * allowed must not come back after a quick one said the switch is off. The menu bar is another
 * process, so this is looked up after the write, when whoever forgets has either seen it or left
 * the time behind.
 */
async function keep(key: string, answer: Answer<object>, askedAt: number, store: Store) {
  await store.setItem(key, JSON.stringify({ schema: SUPPORTED_SCHEMA, ...answer }));
  if (Number((await store.getItem(FORGOTTEN)) ?? -1) >= askedAt) await store.removeItem(key);
}

type Asking<Body> = {
  ask: () => Promise<Answer<Body>>;
  /** Where the last answer is kept. None for a question whose old answer would only mislead. */
  key?: string;
  read: (body: Record<string, unknown>) => Body;
  /** Whether an answer names nothing. An old one that does is worth nothing: the failure is shown alone. */
  isEmpty?: (answer: Body) => boolean;
};

/**
 * Asks, and falls back on the last answer when Netfox is closed or silent. Never on another
 * failure, which the person has to act on.
 */
export async function askOrRecall<Body>(asking: Asking<Body>, store: Store): Promise<Outcome<Body>> {
  const { ask, key, isEmpty } = asking;
  const askedAt = Date.now();
  try {
    const answer = await ask();
    // an answer that could not be kept is still an answer
    if (key) await keep(key, answer, askedAt, store).catch(() => undefined);
    return { answer, failure: null };
  } catch (error) {
    const failure =
      error instanceof NetfoxFailure ? error : new NetfoxFailure("unreadable", (error as Error)?.message ?? "");
    const mayRecall = failure.kind === "notRunning" || failure.kind === "noAnswer";
    if (!key || !mayRecall) return { answer: null, failure };
    // when the kept answer cannot be read, the failure is shown alone
    const answer = await recall(key, asking.read, store).catch(() => null);
    return { answer: answer && isEmpty?.(answer) ? null : answer, failure };
  }
}

async function recall<Body>(key: string, read: Asking<Body>["read"], store: Store): Promise<Answer<Body> | null> {
  const kept = await store.getItem(key);
  if (!kept || (await store.getItem(REFUSED))) return null;
  try {
    return parseAnswer(kept, read);
  } catch {
    // written by another version of this extension
    await store.removeItem(key);
    return null;
  }
}
