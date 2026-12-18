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
import { useCachedPromise, usePromise } from "@raycast/utils";
import { join } from "path";
import { useEffect, useRef, useState } from "react";
import {
  AgyAccount,
  AgyError,
  AgyQuotaGroup,
  AgyListData,
  addCurrentAccount,
  cancelLogin,
  LoginState,
  listAccounts,
  readLoginAlias,
  readLoginState,
  refreshUsage,
  startLoginHelper,
  submitLoginCode,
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
 * The tightest remaining percentage across quota groups: that is the one that
 * decides whether another request still fits, so it is what the row shows.
 */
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
  const [login, setLogin] = useState<LoginState | undefined>(() =>
    readLoginState(),
  );

  const loginActive =
    login !== undefined &&
    (login.status === "starting" ||
      login.status === "waiting" ||
      login.status === "verifying");
  // "waiting" is excluded on purpose: the Actions row already offers the code
  // entry, so a second "waiting for code" row would be pure duplication.
  const loginBusy =
    login?.status === "starting" || login?.status === "verifying";

  useEffect(() => {
    const timer = setInterval(() => {
      const next = readLoginState();
      // readLoginState parses a fresh object every tick; keep the previous one
      // when nothing changed so Raycast does not re-render every 800 ms.
      setLogin((previous) =>
        previous?.updatedAt === next?.updatedAt &&
        previous?.status === next?.status &&
        previous?.url === next?.url &&
        previous?.message === next?.message &&
        previous?.code_sent === next?.code_sent &&
        previous?.expires_at === next?.expires_at
          ? previous
          : next,
      );
    }, 800);
    return () => clearInterval(timer);
  }, []);

  const accounts = listData?.list?.accounts ?? [];

  function revalidate() {
    revalidateAccounts();
    void revalidateUsage();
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
      isLoading={isLoading || usageLoading || loginBusy}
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
                title={account.alias || account.email}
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
                    <Action
                      title={
                        account.active
                          ? "Already Active"
                          : "Switch to " + accountLabel(account)
                      }
                      icon={Icon.Switch}
                      style={Action.Style.Destructive}
                      onAction={() => switchTo(account)}
                    />
                    <Action
                      title="View Quota"
                      icon={Icon.Gauge}
                      onAction={() => push(<QuotaDetail account={merged} />)}
                    />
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
          title={
            loginActive ? "Enter Authorization Code" : "Sign In Another Account"
          }
          subtitle={
            loginActive
              ? "A sign-in is already open · continue with the code"
              : "Google sign-in inside Raycast · no terminal"
          }
          accessories={
            loginActive
              ? [{ tag: { value: "in progress", color: Color.Blue } }]
              : undefined
          }
          actions={
            <ActionPanel>
              <Action
                title={
                  loginActive
                    ? "Enter Authorization Code"
                    : "Sign in Another Account"
                }
                icon={Icon.LockUnlocked}
                onAction={() =>
                  push(
                    <SignInForm
                      resume={loginActive}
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
              {loginActive && login?.url ? (
                <Action
                  title="Open Google Page Again"
                  icon={Icon.Globe}
                  onAction={() => open(login.url)}
                />
              ) : null}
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
  const hours = Math.round(minutes / 60);
  if (hours < 24) return "in " + hours + "h";
  // Days are floored (matching Antigravity) and the remainder is kept, so
  // "2d 15h" never looks like a rounding mistake.
  const days = Math.floor(minutes / 1440);
  const rest = Math.round((minutes - days * 1440) / 60);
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

  async function submit() {
    setSubmitting(true);
    setError(undefined);
    try {
      await addCurrentAccount(alias);
      onSaved();
      pop();
    } catch (addError) {
      setError(formatError(addError));
      setSubmitting(false);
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

export function SignInForm({
  onLaunched,
  resume = false,
}: {
  onLaunched: () => void;
  resume?: boolean;
}) {
  const { pop } = useNavigation();
  const [alias, setAlias] = useState(() => readLoginAlias() ?? "work");
  // Step 2 opens immediately: the Google page is fetched in the background and
  // the form doubles as the loading surface while that happens.
  const [phase, setPhase] = useState<
    "alias" | "code" | "waiting" | "done" | "error"
  >(resume ? "code" : "alias");
  const [url, setUrl] = useState("");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [expiresAt, setExpiresAt] = useState<string | undefined>(() =>
    resume ? readLoginState()?.expires_at : undefined,
  );
  const [now, setNow] = useState(() => Date.now());
  const finished = useRef(false);
  const settled = useRef(false);
  const opened = useRef(false);
  // Fresh sign-ins must ignore the previous run's session file entirely.
  const active = useRef(resume);
  const startedAt = useRef(0);
  const hasDeadline = useRef(false);
  const responseTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const attempt = useRef(0);

  function clearResponseTimeout() {
    if (responseTimeout.current !== undefined) {
      clearTimeout(responseTimeout.current);
      responseTimeout.current = undefined;
    }
  }

  function applyState(state: LoginState) {
    if (settled.current) return;
    if (state.url) setUrl(state.url);
    if (state.expires_at) setExpiresAt(state.expires_at);
    // Only tick the countdown while a live session actually has a deadline.
    hasDeadline.current =
      state.status === "starting" ||
      state.status === "waiting" ||
      state.status === "verifying";
    if (state.status === "starting") {
      // Step 2 stays open and spins until the authorization URL exists.
    } else if (state.status === "waiting") {
      setPhase("code");
    } else if (state.status === "verifying") {
      setPhase("waiting");
    } else if (state.status === "ok") {
      settled.current = true;
      setPhase("done");
      if (!finished.current) {
        finished.current = true;
        onLaunched();
      }
    } else if (state.status === "error") {
      settled.current = true;
      setMessage(
        state.code_sent
          ? "The authorization code was rejected. Codes are single-use and expire within minutes — start over and paste the code from the newest browser tab."
          : summarizeLoginOutput(state.message) || "agy-auth login failed",
      );
      setPhase("error");
    }
  }

  useEffect(() => {
    if (resume) {
      const initial = readLoginState();
      if (initial) applyState(initial);
    }
    const timer = setInterval(() => {
      if (hasDeadline.current) setNow(Date.now());
      if (!active.current) return;
      const state = readLoginState();
      if (!state) return;
      // A stale file from an earlier attempt must not drive a fresh sign-in.
      if (!resume && startedAt.current && state.updatedAt) {
        const updated = Date.parse(state.updatedAt);
        if (!Number.isNaN(updated) && updated < startedAt.current - 500) return;
      }
      applyState(state);
    }, 500);
    return () => {
      clearInterval(timer);
      if (responseTimeout.current !== undefined) {
        clearTimeout(responseTimeout.current);
        responseTimeout.current = undefined;
      }
      // Invalidate callbacks that were already queued when the form closed.
      attempt.current += 1;
    };
  }, []);

  const remainingMs = expiresAt ? new Date(expiresAt).getTime() - now : 0;
  const expired = expiresAt !== undefined && remainingMs <= 0;

  // The authorization URL dies after five minutes; stop accepting codes then.
  useEffect(() => {
    if (!expired || settled.current || phase === "done") return;
    settled.current = true;
    hasDeadline.current = false;
    cancelLogin();
    setMessage("The sign-in link expired. Start over to get a fresh one.");
    setPhase("error");
  }, [expired, phase]);

  function countdown(): string {
    if (!expiresAt) return "";
    const total = Math.max(0, Math.floor(remainingMs / 1000));
    const minutes = Math.floor(total / 60);
    const seconds = String(total % 60).padStart(2, "0");
    return minutes + ":" + seconds;
  }

  async function begin() {
    // A double submit would start two helpers and open two Google pages.
    if (opened.current) return;
    opened.current = true;
    clearResponseTimeout();
    const attemptId = ++attempt.current;
    finished.current = false;
    settled.current = false;
    active.current = true;
    startedAt.current = Date.now();
    // Stop any helper from the previous attempt before the toast below awaits;
    // the poll must not pick up stale state in between.
    cancelLogin();
    hasDeadline.current = false;
    setUrl("");
    setExpiresAt(undefined);
    setPhase("code");
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Starting Google sign-in…",
    });
    try {
      await startLoginHelper(alias);
      toast.style = Toast.Style.Success;
      toast.title = "Sign-in page opened";
      toast.message = "Approve access, then paste the code.";
    } catch (launchError) {
      if (attempt.current !== attemptId) return;
      settled.current = true;
      active.current = false;
      hasDeadline.current = false;
      const message = formatError(launchError);
      setMessage(message);
      setPhase("error");
      toast.style = Toast.Style.Failure;
      toast.title = "Could not start sign-in";
      toast.message = message;
      return;
    }
    if (attempt.current !== attemptId) return;
    // Keep the handle on this attempt's timeout. Starting over clears it so a
    // slow previous attempt can never settle a newer sign-in.
    responseTimeout.current = setTimeout(() => {
      responseTimeout.current = undefined;
      if (settled.current || attempt.current !== attemptId) return;
      const state = readLoginState();
      if (!state || state.status === "starting") {
        settled.current = true;
        active.current = false;
        hasDeadline.current = false;
        cancelLogin();
        setMessage(
          "The login helper did not respond. Start over to try again.",
        );
        setPhase("error");
      }
    }, 25000);
  }

  function submitCode() {
    const trimmed = code.trim();
    if (!trimmed) return;
    if (expired) {
      settled.current = true;
      active.current = false;
      hasDeadline.current = false;
      clearResponseTimeout();
      cancelLogin();
      setMessage("The sign-in link expired. Start over to get a fresh one.");
      setPhase("error");
      return;
    }
    if (!trimmed.startsWith("4/")) {
      // Stop polling before showing the local validation error; otherwise the
      // next read of the still-waiting helper would switch back to the form.
      settled.current = true;
      active.current = false;
      hasDeadline.current = false;
      clearResponseTimeout();
      cancelLogin();
      setMessage(
        'That does not look like an authorization code — it should start with "4/".',
      );
      setPhase("error");
      return;
    }
    submitLoginCode(trimmed);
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
            <Action.CopyToClipboard title="Copy Sign-In Link" content={url} />
            <Action
              title="Open Browser Again"
              icon={Icon.Globe}
              onAction={() => open(url)}
            />
          </ActionPanel>
        }
      >
        <Form.Description
          text={
            waitingForUrl
              ? "Opening the Google sign-in page… this usually takes a few seconds."
              : "1. Approve access in the browser with the other Google account."
          }
        />
        {waitingForUrl ? null : (
          <Form.Description text="2. The callback page shows a code. Paste it below." />
        )}
        {expiresAt ? (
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
          onChange={setCode}
        />
      </Form>
    );
  }

  if (phase === "waiting") {
    return (
      <Detail
        isLoading
        markdown={"# Verifying the code…\n\nDo not close Raycast."}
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
                clearResponseTimeout();
                attempt.current += 1;
                cancelLogin();
                settled.current = false;
                opened.current = false;
                active.current = false;
                startedAt.current = 0;
                hasDeadline.current = false;
                setUrl("");
                setCode("");
                setMessage("");
                setExpiresAt(undefined);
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
      <Form.Description text="Raycast shows the Google link and asks for the authorization code; no terminal is needed." />
    </Form>
  );
}
