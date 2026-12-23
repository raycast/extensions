import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Detail,
  Form,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  environment,
  open,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useCachedPromise, usePromise } from "@raycast/utils";
import { join } from "path";
import { useEffect, useRef, useState } from "react";
import {
  AgyAccount,
  AgyError,
  AgyQuotaGroup,
  AgyListData,
  addCurrentAccount,
  LoginSession,
  listAccounts,
  refreshUsage,
  startLogin,
  switchAccount,
} from "./lib/agy";

interface AccountsResult {
  list?: AgyListData;
  failure?: string;
}

function formatError(error: unknown): string {
  if (error instanceof AgyError) {
    return error.detail ? error.message + " — " + error.detail : error.message;
  }
  return String(error).slice(0, 240);
}

function summarizeLoginOutput(output: string): string {
  const lines = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const picked = lines.filter((line) => /^(error|hint):/i.test(line));
  if (picked.length > 0) return picked.join("\n");
  // agy-auth exits silently when the pasted code is malformed or already used,
  // so the raw buffer is just the browser URL and guidance text.
  const meaningful = lines.filter(
    (line) =>
      !line.startsWith("https://") &&
      !/accounts\.google\.com|oauth-callback|Open this URL|After approving|paste the authorization code/i.test(
        line,
      ),
  );
  if (meaningful.length === 0) {
    return "The authorization code was rejected. Codes are single-use and expire within minutes — start over and paste a fresh one.";
  }
  return meaningful.slice(-3).join("\n").slice(-400);
}

function accountLabel(account: AgyAccount): string {
  return account.alias || account.email || account.id;
}

function quotaGroups(account: AgyAccount): Record<string, unknown>[] {
  const groups = (account as unknown as Record<string, unknown>).groups;
  return Array.isArray(groups) ? (groups as Record<string, unknown>[]) : [];
}

function groupName(group: Record<string, unknown>): string {
  for (const key of ["name", "label", "title", "id"]) {
    const value = group[key];
    if (typeof value === "string" && value.length > 0) return value;
  }
  return "quota";
}

interface WindowUsage {
  percent: number;
  fraction?: number;
  reset?: string;
}

/**
 * Always three digits wide so the 5h and 7d columns line up no matter what the
 * numbers are; figure spaces keep the same advance width as digits.
 */
function formatPercent(usage: WindowUsage): string {
  const percent = Math.max(usage.percent, (usage.fraction ?? 0) > 0 ? 1 : 0);
  const digits = String(percent);
  return " ".repeat(Math.max(0, 3 - digits.length)) + digits + "%";
}

/**
 * Antigravity shows each model family separately; the list row mirrors its
 * primary panel by using the Gemini group, so the percentage and the reset
 * countdown always describe the same quota.
 */
function primaryGroup(account: AgyAccount): AgyQuotaGroup | undefined {
  const groups = account.groups ?? [];
  return groups.find((group) => /gemini/i.test(group.name ?? "")) ?? groups[0];
}

function windowUsage(
  account: AgyAccount,
  window: "5h" | "7d",
): WindowUsage | undefined {
  let best: WindowUsage | undefined;
  for (const group of [primaryGroup(account)].filter(
    Boolean,
  ) as AgyQuotaGroup[]) {
    for (const bucket of group.buckets ?? []) {
      const isMatch =
        window === "5h"
          ? bucket.window === "5h" || /5h/i.test(bucket.id ?? "")
          : bucket.window === "weekly" || /weekly/i.test(bucket.id ?? "");
      if (!isMatch || typeof bucket.remaining_percent !== "number") continue;
      if (!best || bucket.remaining_percent < best.percent) {
        best = {
          percent: bucket.remaining_percent,
          fraction: bucket.remaining_fraction,
          reset: bucket.reset_time,
        };
      }
    }
  }
  return best;
}

function quotaColor(percent: number): Color {
  if (percent >= 50) return Color.Green;
  if (percent >= 20) return Color.Yellow;
  return Color.Red;
}

interface AccessoryLike {
  icon?: { source: string };
  text?: { value: string; color?: Color };
  tag?: { value: string; color?: Color };
}

/** Circular progress asset, bucketed to the 10% steps that ship in assets/rings. */
function ringSource(percent: number): string {
  const step = Math.max(0, Math.min(100, Math.round(percent / 10) * 10));
  return join(environment.assetsPath, "rings", "ring-" + step + ".png");
}

/**
 * One ring per window: the ring itself carries the percentage and the semantic
 * color, the label carries the window name and the reset hint when it matters.
 */
function quotaAccessories(account: AgyAccount): AccessoryLike[] {
  const five = windowUsage(account, "5h");
  const weekly = windowUsage(account, "7d");
  const out: AccessoryLike[] = [];

  // The two quota columns keep a fixed width; the reset countdown is a separate
  // trailing element so it cannot shift them.
  if (five) {
    out.push({
      icon: { source: ringSource(five.percent) },
      text: {
        value: "5h " + formatPercent(five),
        color: quotaColor(five.percent),
      },
    });
  }
  if (weekly) {
    out.push({
      icon: { source: ringSource(weekly.percent) },
      text: {
        value: "7d " + formatPercent(weekly),
        color: quotaColor(weekly.percent),
      },
    });
    if (weekly.reset) {
      out.push({
        text: {
          value: "resets " + humanReset(weekly.reset),
          color: Color.SecondaryText,
        },
      });
    }
  }
  return out;
}

async function loadAccounts(): Promise<AccountsResult> {
  try {
    return { list: await listAccounts() };
  } catch (error) {
    return { failure: formatError(error) };
  }
}

export default function AntigravitySwitch() {
  const { push } = useNavigation();
  // Two independent reads: the account list skips the network, quota catches up
  // in the background and is served from cache on the next open.
  const {
    data: listData,
    isLoading,
    revalidate: revalidateAccounts,
  } = usePromise(loadAccounts, []);
  // useCachedPromise keeps the last successful quota between runs and serialises
  // refreshes, so an older response can never overwrite a newer one.
  const {
    data: usageData,
    isLoading: usageLoading,
    revalidate: revalidateUsage,
  } = useCachedPromise(refreshUsage, [], {
    keepPreviousData: true,
    failureToastOptions: {
      title: "Quota refresh failed",
    },
  });
  const usage = usageData ?? [];

  const accounts = listData?.list?.accounts ?? [];

  async function revalidate() {
    await Promise.all([revalidateAccounts(), revalidateUsage()]);
  }

  async function run(text: string, action: () => Promise<string>) {
    const toast = await showToast({ style: Toast.Style.Animated, title: text });
    try {
      const detail = await action();
      toast.style = Toast.Style.Success;
      toast.title = detail;
      await revalidate();
    } catch (error) {
      const message = formatError(error);
      toast.style = Toast.Style.Failure;
      toast.title = "Failed";
      toast.message = message;
    }
  }

  async function switchTo(account: AgyAccount) {
    const confirmed = await confirmAlert({
      title: "Switch to " + accountLabel(account) + "?",
      message:
        "The CLI credential and the Desktop profile are swapped, then Antigravity restarts with the new account.",
      primaryAction: {
        title: "Switch and Restart",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    await run("Switching to " + accountLabel(account) + "…", async () => {
      await switchAccount(account.alias ?? account.email ?? account.id, true);
      return "Now using " + accountLabel(account);
    });
  }

  const quotaNote =
    accounts.length > 0 &&
    usage.length > 0 &&
    usage.every((entry) => entry.usage_error === "network")
      ? "Quota needs Google reachability; set a working proxy in the extension preferences."
      : undefined;

  return (
    <List
      isLoading={isLoading || usageLoading}
      searchBarPlaceholder="Search accounts…"
    >
      <List.Section
        title="Accounts"
        subtitle={
          quotaNote ??
          (accounts.length > 0 ? accounts.length + " saved" : undefined)
        }
      >
        {listData?.failure ? (
          <List.Item
            icon={Icon.Warning}
            title="Could not read accounts"
            subtitle={listData.failure}
            actions={
              <ActionPanel>
                <Action
                  title="Retry"
                  icon={Icon.ArrowClockwise}
                  onAction={revalidate}
                />
              </ActionPanel>
            }
          />
        ) : accounts.length === 0 ? (
          <List.Item
            icon={Icon.AddPerson}
            title="No account stored yet"
            subtitle="Sign in with Antigravity first, then add it here"
            actions={
              <ActionPanel>
                <Action
                  title="Add Current Account"
                  icon={Icon.Plus}
                  onAction={() => push(<AddAccountForm onSaved={revalidate} />)}
                />
                <Action
                  title="Sign in Another Account"
                  icon={Icon.LockUnlocked}
                  onAction={() =>
                    push(
                      <SignInForm
                        onLaunched={() => {
                          showToast({
                            style: Toast.Style.Success,
                            title: "Signed in",
                            message: "Account stored",
                          });
                          revalidate();
                        }}
                      />,
                    )
                  }
                />
              </ActionPanel>
            }
          />
        ) : null}
        {[...accounts]
          .sort((left, right) => Number(right.active) - Number(left.active))
          .map((account) => {
            const merged =
              usage.find((entry: AgyAccount) => entry.id === account.id) ??
              account;
            const quota = quotaAccessories(merged);
            return (
              <List.Item
                key={account.id}
                icon={Icon.Person}
                title={account.alias || account.email || account.id}
                subtitle={account.alias ? account.email : undefined}
                accessories={[
                  ...(account.active
                    ? [{ tag: { value: "Active", color: Color.Green } }]
                    : []),
                  ...quota,
                  ...(quota.length === 0 && merged.usage_error
                    ? [
                        {
                          text: {
                            value: "quota unavailable",
                            color: Color.Orange,
                          },
                        },
                      ]
                    : []),
                ]}
                keywords={[account.email, account.alias ?? "", account.id]}
                actions={
                  <ActionPanel>
                    {account.active ? (
                      <>
                        <Action
                          title="View Quota"
                          icon={Icon.Gauge}
                          onAction={() =>
                            push(<QuotaDetail account={merged} />)
                          }
                        />
                        <Action
                          title={"Re-apply " + accountLabel(account)}
                          icon={Icon.Switch}
                          onAction={() => switchTo(account)}
                        />
                      </>
                    ) : (
                      <>
                        <Action
                          title={"Switch to " + accountLabel(account)}
                          icon={Icon.Switch}
                          style={Action.Style.Destructive}
                          onAction={() => switchTo(account)}
                        />
                        <Action
                          title="View Quota"
                          icon={Icon.Gauge}
                          onAction={() =>
                            push(<QuotaDetail account={merged} />)
                          }
                        />
                      </>
                    )}
                    <Action
                      title="Refresh Quota"
                      icon={Icon.ArrowClockwise}
                      onAction={() => void revalidateUsage()}
                    />
                    <Action.CopyToClipboard
                      title="Copy Email"
                      content={account.email}
                    />
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={revalidate}
                    />
                  </ActionPanel>
                }
              />
            );
          })}
      </List.Section>

      <List.Section title="Actions">
        <List.Item
          icon={Icon.AddPerson}
          title="Add Current Account"
          subtitle="Snapshot the account Antigravity is signed in with"
          actions={
            <ActionPanel>
              <Action
                title="Add Current Account"
                icon={Icon.Plus}
                onAction={() => push(<AddAccountForm onSaved={revalidate} />)}
              />
            </ActionPanel>
          }
        />
        <List.Item
          icon={Icon.LockUnlocked}
          title="Sign In Another Account"
          subtitle="Google sign-in inside Raycast · no terminal"
          actions={
            <ActionPanel>
              <Action
                title="Sign in Another Account"
                icon={Icon.LockUnlocked}
                onAction={() =>
                  push(
                    <SignInForm
                      onLaunched={() => {
                        showToast({
                          style: Toast.Style.Success,
                          title: "Signed in",
                          message: "Account stored",
                        });
                        revalidate();
                      }}
                    />,
                  )
                }
              />
            </ActionPanel>
          }
        />
        <List.Item
          icon={Icon.ArrowClockwise}
          title="Refresh"
          subtitle="Re-read accounts and quota"
          actions={
            <ActionPanel>
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}

function quotaBar(percent: number): string {
  const filled = Math.max(0, Math.min(10, Math.round(percent / 10)));
  return "▰".repeat(filled) + "▱".repeat(10 - filled);
}

function humanReset(value?: string): string {
  if (!value) return "—";
  const when = new Date(value);
  if (Number.isNaN(when.getTime())) return value;
  const minutes = Math.round((when.getTime() - Date.now()) / 60000);
  if (minutes <= 0) return "now";
  if (minutes < 60) return "in " + minutes + "m";
  const totalHours = Math.round(minutes / 60);
  if (totalHours < 24) return "in " + totalHours + "h";
  // Days are floored (matching Antigravity) and the remainder is kept, so
  // "2d 15h" never looks like a rounding mistake and 24h carries into days.
  const days = Math.floor(totalHours / 24);
  const rest = totalHours % 24;
  return "in " + days + "d" + (rest > 0 ? " " + rest + "h" : "");
}

export function QuotaDetail({ account }: { account: AgyAccount }) {
  const groups = quotaGroups(account);
  const lines = [
    "**" + (account.alias ? account.alias + " · " : "") + account.email + "**",
    "",
  ];
  if (account.usage_error)
    lines.push("> Quota unavailable: " + account.usage_error, "");
  if (groups.length === 0) {
    lines.push(
      "No quota groups returned. Use **Refresh Quota** once Google is reachable.",
    );
  } else {
    for (const group of groups) {
      const buckets =
        (group.buckets as
          | {
              window?: string;
              name?: string;
              remaining_percent?: number;
              reset_time?: string;
            }[]
          | undefined) ?? [];
      lines.push("### " + groupName(group), "");
      if (buckets.length === 0) {
        lines.push("_No data._", "");
        continue;
      }
      for (const bucket of buckets) {
        const percent =
          typeof bucket.remaining_percent === "number"
            ? bucket.remaining_percent
            : 0;
        const label =
          bucket.window === "5h"
            ? "5-hour window"
            : bucket.window === "weekly"
              ? "7-day window"
              : (bucket.window ?? bucket.name ?? "limit");
        lines.push(
          "**" +
            label +
            "** · " +
            percent +
            "%  " +
            quotaBar(percent) +
            "  _" +
            humanReset(bucket.reset_time) +
            "_",
          "",
        );
      }
    }
  }
  return (
    <Detail
      markdown={lines.join("\n")}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Email" content={account.email} />
        </ActionPanel>
      }
    />
  );
}

function AddAccountForm({ onSaved }: { onSaved: () => void }) {
  const { pop } = useNavigation();
  const [alias, setAlias] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function submit() {
    if (inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setError(undefined);
    try {
      await addCurrentAccount(alias);
      onSaved();
      if (mounted.current) pop();
    } catch (addError) {
      if (mounted.current) {
        setError(formatError(addError));
        setSubmitting(false);
      }
    } finally {
      inFlight.current = false;
    }
  }

  return (
    <Form
      isLoading={submitting}
      navigationTitle="Add Current Account"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Add Account"
            icon={Icon.Check}
            onSubmit={submit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="alias"
        title="Alias"
        placeholder="personal (optional)"
        value={alias}
        onChange={setAlias}
      />
      {error ? <Form.Description text={"Could not add: " + error} /> : null}
      <Form.Description text="Saves whatever account Antigravity is currently signed in with. To use another Google account, sign in first, then add it here." />
    </Form>
  );
}

export function SignInForm({ onLaunched }: { onLaunched: () => void }) {
  const { pop } = useNavigation();
  const [alias, setAlias] = useState("work");
  // Step 2 opens immediately: agy-auth starts in the background and the form
  // doubles as the loading surface until the Google URL arrives.
  const [phase, setPhase] = useState<
    "alias" | "code" | "waiting" | "done" | "error"
  >("alias");
  const [url, setUrl] = useState("");
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | undefined>();
  const [message, setMessage] = useState("");
  const [expiresAt, setExpiresAt] = useState<number | undefined>();
  const [now, setNow] = useState(() => Date.now());
  const finished = useRef(false);
  const settled = useRef(false);
  const opened = useRef(false);
  const gotUrl = useRef(false);
  const session = useRef<LoginSession | undefined>(undefined);
  const responseTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const verifyTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const attempt = useRef(0);

  function clearResponseTimeout() {
    if (responseTimeout.current !== undefined) {
      clearTimeout(responseTimeout.current);
      responseTimeout.current = undefined;
    }
  }

  function clearVerifyTimeout() {
    if (verifyTimeout.current !== undefined) {
      clearTimeout(verifyTimeout.current);
      verifyTimeout.current = undefined;
    }
  }

  function stopSession() {
    const activeSession = session.current;
    session.current = undefined;
    activeSession?.cancel();
  }

  function clearAttempt() {
    clearResponseTimeout();
    clearVerifyTimeout();
    stopSession();
    // Invalidate URL/done callbacks from a session that is still unwinding.
    attempt.current += 1;
  }

  useEffect(() => {
    return () => clearAttempt();
  }, []);

  const remainingMs = expiresAt !== undefined ? expiresAt - now : 0;
  const expired =
    expiresAt !== undefined && remainingMs <= 0 && phase === "code";

  useEffect(() => {
    if (!expiresAt || phase !== "code") return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [expiresAt, phase]);

  // The authorization URL dies after five minutes; stop accepting codes then.
  useEffect(() => {
    if (!expired || settled.current) return;
    settled.current = true;
    clearAttempt();
    setMessage("The sign-in link expired. Start over to get a fresh one.");
    setPhase("error");
  }, [expired]);

  function countdown(): string {
    if (expiresAt === undefined) return "";
    const total = Math.max(0, Math.floor(remainingMs / 1000));
    const minutes = Math.floor(total / 60);
    const seconds = String(total % 60).padStart(2, "0");
    return minutes + ":" + seconds;
  }

  async function begin() {
    // A double submit would start two processes and open two Google pages.
    if (opened.current) return;
    opened.current = true;
    clearAttempt();
    const attemptId = attempt.current;
    finished.current = false;
    settled.current = false;
    gotUrl.current = false;
    setUrl("");
    setCode("");
    setCodeError(undefined);
    setMessage("");
    setExpiresAt(undefined);
    setNow(Date.now());
    setPhase("code");
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Starting Google sign-in…",
    });

    let activeSession: LoginSession;
    try {
      activeSession = await startLogin(alias, (nextUrl) => {
        if (settled.current || attempt.current !== attemptId) return;
        gotUrl.current = true;
        setUrl(nextUrl);
        setExpiresAt(Date.now() + 5 * 60 * 1000);
        setNow(Date.now());
        toast.style = Toast.Style.Success;
        toast.title = "Sign-in started";
        toast.message = "Approve access in the browser, then paste the code.";
        void open(nextUrl).catch((error) => {
          void showFailureToast(error, {
            title: "Could not open browser",
          });
        });
      });
    } catch (launchError) {
      if (attempt.current !== attemptId) return;
      settled.current = true;
      const launchMessage = formatError(launchError);
      setMessage(launchMessage);
      setPhase("error");
      toast.style = Toast.Style.Failure;
      toast.title = "Could not start sign-in";
      toast.message = launchMessage;
      return;
    }

    if (attempt.current !== attemptId || settled.current) {
      activeSession.cancel();
      return;
    }
    session.current = activeSession;

    // Keep the handle on this attempt's timeout. Starting over clears it so a
    // slow previous attempt can never settle a newer sign-in.
    responseTimeout.current = setTimeout(() => {
      responseTimeout.current = undefined;
      if (settled.current || attempt.current !== attemptId || gotUrl.current)
        return;
      settled.current = true;
      clearAttempt();
      toast.style = Toast.Style.Failure;
      toast.title = "Sign-in timed out";
      setMessage(
        "agy-auth did not return a sign-in link. Start over to try again.",
      );
      setPhase("error");
    }, 25000);

    void activeSession.done.then((result) => {
      if (attempt.current !== attemptId || settled.current) return;
      clearResponseTimeout();
      clearVerifyTimeout();
      session.current = undefined;
      if (result.ok) {
        settled.current = true;
        setPhase("done");
        if (!finished.current) {
          finished.current = true;
          onLaunched();
        }
        return;
      }
      const errorMessage =
        summarizeLoginOutput(result.output) || "agy-auth login failed.";
      settled.current = true;
      toast.style = Toast.Style.Failure;
      toast.title = "Sign-in failed";
      toast.message = errorMessage;
      setMessage(errorMessage);
      setPhase("error");
    });
  }

  function failLocally(errorMessage: string) {
    settled.current = true;
    clearAttempt();
    setMessage(errorMessage);
    setPhase("error");
  }

  function submitCode() {
    const trimmed = code.trim();
    if (!trimmed) {
      setCodeError("Paste the authorization code from the browser.");
      return;
    }
    if (expired) {
      failLocally("The sign-in link expired. Start over to get a fresh one.");
      return;
    }
    if (/[\r\n]/.test(trimmed)) {
      setCodeError("Authorization code must be a single line.");
      return;
    }
    if (!trimmed.startsWith("4/")) {
      setCodeError(
        'That does not look like an authorization code — it should start with "4/".',
      );
      return;
    }
    if (!session.current) {
      failLocally("The sign-in process is no longer running. Start over.");
      return;
    }
    clearResponseTimeout();
    setCodeError(undefined);
    const submitted = session.current.submit(trimmed);
    if (!submitted) {
      failLocally(
        "The sign-in process is no longer accepting input. Start over.",
      );
      return;
    }
    const attemptId = attempt.current;
    verifyTimeout.current = setTimeout(() => {
      verifyTimeout.current = undefined;
      if (settled.current || attempt.current !== attemptId) return;
      failLocally("Verification timed out. Start over to try again.");
    }, 60_000);
    setPhase("waiting");
  }

  if (phase === "code") {
    const waitingForUrl = !url;
    return (
      <Form
        isLoading={waitingForUrl}
        navigationTitle="Sign In Another Account"
        actions={
          <ActionPanel>
            <Action.SubmitForm
              title="Submit Code"
              icon={Icon.Check}
              onSubmit={submitCode}
            />
            {url ? (
              <>
                <Action.CopyToClipboard
                  title="Copy Sign-In Link"
                  content={url}
                />
                <Action
                  title="Open Browser Again"
                  icon={Icon.Globe}
                  onAction={() => {
                    void open(url).catch((error) => {
                      void showFailureToast(error, {
                        title: "Could not open browser",
                      });
                    });
                  }}
                />
              </>
            ) : null}
          </ActionPanel>
        }
      >
        <Form.Description
          text={
            waitingForUrl
              ? "Opening the Google sign-in page… this usually takes a few seconds."
              : "1. Approve access in the browser with the other Google account. Keep this view open while signing in."
          }
        />
        {waitingForUrl ? null : (
          <Form.Description text="2. The callback page shows a code. Paste it below." />
        )}
        {expiresAt !== undefined ? (
          <Form.Description
            text={
              "Link expires in " +
              countdown() +
              ". After that, start over for a fresh link."
            }
          />
        ) : null}
        <Form.TextField
          id="code"
          title="Code"
          placeholder="paste the authorization code"
          value={code}
          error={codeError}
          onChange={(value) => {
            setCodeError(undefined);
            setCode(value);
          }}
        />
      </Form>
    );
  }

  if (phase === "waiting") {
    return (
      <Detail
        isLoading
        markdown={"# Verifying the code…\n\nDo not close Raycast."}
        actions={
          <ActionPanel>
            <Action
              title="Cancel"
              icon={Icon.XMarkCircle}
              onAction={() => failLocally("Sign-in cancelled.")}
            />
          </ActionPanel>
        }
      />
    );
  }

  if (phase === "done") {
    return (
      <Detail
        markdown={
          "# Account added\n\nThe new account is stored. Switch to it from the list."
        }
        actions={
          <ActionPanel>
            <Action
              title="Back to Accounts"
              icon={Icon.ArrowLeft}
              onAction={pop}
            />
          </ActionPanel>
        }
      />
    );
  }

  if (phase === "error") {
    return (
      <Detail
        markdown={"# Sign-in failed\n\n" + message}
        actions={
          <ActionPanel>
            <Action
              title="Start over"
              icon={Icon.ArrowCounterClockwise}
              onAction={() => {
                clearAttempt();
                settled.current = false;
                opened.current = false;
                finished.current = false;
                gotUrl.current = false;
                setUrl("");
                setCode("");
                setCodeError(undefined);
                setMessage("");
                setExpiresAt(undefined);
                setNow(Date.now());
                setPhase("alias");
              }}
            />
            <Action title="Back" icon={Icon.ArrowLeft} onAction={pop} />
          </ActionPanel>
        }
      />
    );
  }

  return (
    <Form
      navigationTitle="Sign In Another Account"
      actions={
        <ActionPanel>
          <Action title="Continue" icon={Icon.ArrowRight} onAction={begin} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="alias"
        title="Alias"
        placeholder="work"
        value={alias}
        onChange={setAlias}
      />
      <Form.Description text="Raycast opens the Google sign-in page and asks for the authorization code; no terminal is needed." />
    </Form>
  );
}
