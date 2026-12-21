import { getPreferenceValues } from "@raycast/api";
import { InboxCache } from "./gmail";
import {
  AccountError,
  clientFor,
  connectAccount,
  forgetAddress,
  GmailAccount,
  openMailbox,
  profile,
  rememberAddress,
  savedAccounts,
  SignedOut,
  SignInRequired,
} from "./gmail-auth";
import { Preferences } from "./types";
import { calculateLookBackMinutes } from "./utils";

type Status = "Checking" | "Connected" | "Reconnect" | "Retrying" | "Check settings";
type Inbox = {
  account: GmailAccount;
  cache: InboxCache;
  status: Status;
  next: number;
  failures: number;
  abort: AbortController;
  task?: Promise<void>;
};

function inbox(account: GmailAccount): Inbox {
  return { account, cache: new InboxCache(), status: "Checking", next: 0, failures: 0, abort: new AbortController() };
}

const MAX_CONCURRENT_INBOXES = 4;
const POLL_DELAY_MS = 1500;

function gmailError(error: unknown) {
  type ApiError = { status?: number; data?: { error?: { errors?: { reason?: string }[] } } };
  const response = (error as { response?: ApiError })?.response;
  return { unauthorized: response?.status === 401, reason: response?.data?.error?.errors?.[0]?.reason };
}

// Both Raycast views observe the same session, including while the manager is pushed.
export class GmailSession {
  private inboxes: Inbox[] = [];
  private listeners = new Set<() => void>();
  private active = false;
  private loading = false;
  private busy = false;
  private failed = false;
  private snapshot: ReturnType<GmailSession["state"]>;
  private clientId: string;
  readonly enabled: boolean;
  private readonly options: { minutes: number; unread: boolean; links: boolean };

  constructor(prefs: Preferences) {
    this.clientId = prefs.gmailClientId?.trim() || "";
    this.enabled = prefs.enabledSources !== "imessage" && prefs.emailSource === "gmail";
    const amount = parseInt(prefs.lookBackAmount, 10);
    this.options = {
      minutes: calculateLookBackMinutes(prefs.lookBackUnit, amount > 0 ? amount : 10),
      unread: prefs.ignoreRead,
      links: prefs.enableVerificationLinks !== false,
    };
    this.snapshot = this.state();
  }

  private state() {
    const accounts = this.inboxes.map(({ account, status }) => ({ ...account, status }));
    const cutoff = Date.now() - this.options.minutes * 60000;
    const messages = this.inboxes.flatMap((box) => box.cache.results(cutoff));
    // The first render precedes start(). Don't offer setup while saved logins are still unknown.
    const loading = this.loading || (this.enabled && !this.active);
    return { accounts, hasClientId: !!this.clientId, busy: this.busy, loading, failed: this.failed, messages };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = () => this.snapshot;

  private publish = () => {
    if (!this.active) return;
    const next = this.state();
    const old = this.snapshot;
    if (
      old.hasClientId === next.hasClientId &&
      old.busy === next.busy &&
      old.loading === next.loading &&
      old.failed === next.failed &&
      old.messages.length === next.messages.length &&
      next.messages.every((m, i) => old.messages[i] === m) &&
      old.accounts.length === next.accounts.length &&
      next.accounts.every(
        (a, i) =>
          a.id === old.accounts[i].id && a.status === old.accounts[i].status && a.email === old.accounts[i].email
      )
    )
      return;
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  };

  async start() {
    this.active = true;
    if (!this.enabled || this.loading) return;
    // A missing value on first render must not pin this command to setup.
    // Keep using Settings until it supplies an ID, then leave active logins alone.
    if (!this.clientId) {
      this.clientId = getPreferenceValues<Preferences>().gmailClientId?.trim() || "";
      if (!this.clientId) return this.publish();
    }
    this.loading = true;
    this.failed = false;
    this.publish();
    try {
      this.inboxes = (await savedAccounts()).map(inbox);
    } catch {
      this.failed = true;
    } finally {
      this.loading = false;
      this.publish();
      this.tick();
    }
  }

  stop() {
    this.active = false;
    for (const box of this.inboxes) box.abort.abort();
    this.inboxes = [];
    this.snapshot = this.state();
  }

  // Called by the existing command clock. A slow mailbox neither overlaps
  // itself nor forces the other mailboxes to wait for an entire polling round.
  tick() {
    if (!this.active || !this.enabled || this.loading || this.failed) return;
    if (!this.clientId) return void this.start();
    this.publish(); // Expire old results even if the network is down.
    const available = MAX_CONCURRENT_INBOXES - this.inboxes.filter((i) => i.task).length;
    const due = this.inboxes
      .filter((i) => !i.task && !i.abort.signal.aborted && i.next <= Date.now())
      .sort((a, b) => a.next - b.next);
    for (const box of due.slice(0, available)) {
      box.task = this.refresh(box).finally(() => {
        box.task = undefined;
        this.publish();
      });
    }
  }

  private async refresh(box: Inbox) {
    const {
      account,
      abort: { signal },
    } = box;
    try {
      if (box.status === "Reconnect") {
        // Observe a Settings logout without re-trying a revoked refresh token.
        if (!(await clientFor(account).getTokens())) throw new SignedOut();
        box.next = Date.now() + 5000;
        return;
      }
      const read = async (force = false) => {
        const api = await openMailbox(this.clientId, account, force);
        if (signal.aborted) return;
        if (!account.email) {
          const email = await profile(api);
          if (signal.aborted) return;
          await rememberAddress(account.id, email);
          account.email = email;
          this.publish();
        }
        await box.cache.read(api, { id: account.id, email: account.email }, this.options, this.publish, signal);
      };
      try {
        await read();
      } catch (error) {
        if (!gmailError(error).unauthorized || signal.aborted) throw error;
        await read(true);
      }
      box.status = "Connected";
      box.next = Date.now() + POLL_DELAY_MS;
      box.failures = 0;
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof SignedOut) {
        this.inboxes = this.inboxes.filter((i) => i !== box);
        await forgetAddress(account.id).catch(() => undefined);
        return;
      }
      const { unauthorized, reason } = gmailError(error);
      if (error instanceof SignInRequired || unauthorized || reason === "insufficientPermissions") {
        box.status = "Reconnect";
        box.cache = new InboxCache();
      } else {
        box.status = error instanceof AccountError || reason === "accessNotConfigured" ? "Check settings" : "Retrying";
      }
      box.next = Date.now() + Math.min(60000, 3000 * 2 ** box.failures++);
    }
  }

  async connect(previous?: GmailAccount) {
    if (!this.active || !this.enabled || this.busy || this.loading || this.failed || !this.clientId) return;
    this.busy = true;
    this.publish();
    try {
      const accounts = this.inboxes.map((i) => i.account);
      if (accounts.some((a) => !a.email && a.id !== previous?.id)) {
        throw new AccountError("Finish connecting the original Gmail account first.");
      }
      const account = await connectAccount(this.clientId, accounts, previous);
      const index = this.inboxes.findIndex((i) => i.account.id === account.id);
      if (index >= 0) {
        this.inboxes[index].abort.abort();
        this.inboxes[index] = inbox(account);
      } else {
        this.inboxes.push(inbox(account));
      }
      return account.email;
    } finally {
      this.busy = false;
      this.publish();
      this.tick();
    }
  }

  async remove(id: string) {
    const box = this.inboxes.find((i) => i.account.id === id);
    if (!box || this.busy) return;
    this.busy = true;
    box.abort.abort();
    this.publish();
    try {
      // Wait out any token refresh before deleting, so a late write cannot sign the user back in.
      await box.task;
      await clientFor(box.account).removeTokens();
      this.inboxes = this.inboxes.filter((i) => i !== box);
      await forgetAddress(id);
    } finally {
      box.abort = new AbortController();
      this.busy = false;
      this.publish();
    }
  }
}
