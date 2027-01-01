import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  getSelectedText,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { ResultDetail, SavedDetail } from "./components/result-detail";
import { hasApiKey, usingTestKey, verifyEmail } from "./lib/api";
import { MailvettedError, type VerifyResult } from "./lib/client";
import { extractEmails } from "./lib/email";
import { saveResult } from "./lib/history";
import { STATES, reasonText, stateOf } from "./lib/labels";

const MAX_ADDRESSES = 50;
/** Parallel requests: quick enough for 50 addresses, gentle on the account's rate limit. */
const CONCURRENCY = 3;

type Row = { email: string; result?: VerifyResult; verifiedAt?: number; error?: string; running?: boolean };

function csv(rows: Row[]): string {
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = ["email,state,score,reason,did_you_mean"];
  for (const r of rows) {
    const res = r.result;
    lines.push(
      [
        r.email,
        res?.state ?? (r.error ? "error" : ""),
        res ? String(res.score ?? 0) : "",
        res?.reason ?? r.error ?? "",
        res?.did_you_mean ?? "",
      ]
        .map(esc)
        .join(","),
    );
  }
  return lines.join("\n");
}

export default function VerifyClipboardCommand() {
  const [rows, setRows] = useState<Row[]>([]);
  const [found, setFound] = useState(0);
  const [running, setRunning] = useState(false);
  const stop = useRef(false);

  const { isLoading } = usePromise(
    async () => {
      const selected = await getSelectedText().catch(() => "");
      const fromSelection = extractEmails(selected ?? "");
      const text = fromSelection.length ? selected : ((await Clipboard.readText().catch(() => "")) ?? "");
      return extractEmails(text ?? "");
    },
    [],
    {
      onData: (emails) => {
        setFound(emails.length);
        setRows(emails.slice(0, MAX_ADDRESSES).map((email) => ({ email })));
      },
    },
  );

  const update = (email: string, patch: Partial<Row>) =>
    setRows((current) => current.map((r) => (r.email === email ? { ...r, ...patch } : r)));

  /**
   * A result from a detail view. It only replaces the row for the same address: checking a
   * "did you mean" suggestion must never mark the original (typo) address as deliverable.
   */
  const applyResult = (result: VerifyResult) => {
    const key = result.email.toLowerCase();
    setRows((current) =>
      current.map((r) =>
        r.email.toLowerCase() === key ? { ...r, result, verifiedAt: Date.now(), error: undefined } : r,
      ),
    );
    saveResult(result).catch(() => undefined);
  };

  async function verifyAll(targets: Row[]) {
    const pending = targets.filter((r) => !r.result);
    if (pending.length === 0) return;
    if (!usingTestKey() && pending.length > 1) {
      const ok = await confirmAlert({
        title: `Verify ${pending.length} addresses?`,
        message: `This spends up to ${pending.length} credits. Unknown results are free.`,
        primaryAction: { title: "Verify" },
      });
      if (!ok) return;
    }
    stop.current = false;
    setRunning(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: `Verifying 0 of ${pending.length}` });
    let done = 0;
    let failed = 0;
    const queue = [...pending];

    const worker = async () => {
      while (queue.length && !stop.current) {
        const row = queue.shift()!;
        update(row.email, { running: true, error: undefined });
        try {
          const result = await verifyEmail(row.email);
          update(row.email, { running: false, result, verifiedAt: Date.now() });
          await saveResult(result).catch(() => undefined);
        } catch (error) {
          const message = error instanceof Error ? error.message : "Verification failed";
          failed += 1;
          update(row.email, { running: false, error: message });
          // Nothing else can succeed without a key or credits: stop instead of failing every row.
          if (error instanceof MailvettedError && (error.needsKey || error.outOfCredits)) {
            stop.current = true;
            toast.style = Toast.Style.Failure;
            toast.title = message;
            if (error.needsKey) {
              toast.primaryAction = { title: "Open Preferences", onAction: () => openExtensionPreferences() };
            }
          }
        }
        done += 1;
        if (!stop.current) toast.title = `Verifying ${done} of ${pending.length}`;
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, pending.length) }, worker));
    setRunning(false);
    if (toast.style !== Toast.Style.Failure) {
      const ok = done - failed;
      if (failed > 0) {
        // Network or server errors: say so instead of reporting the batch as verified.
        toast.style = Toast.Style.Failure;
        toast.title = `${failed} of ${done} checks failed`;
        toast.message = ok > 0 ? `${ok} verified. Use Verify All to retry the rest.` : "Use Verify All to retry.";
      } else {
        toast.style = Toast.Style.Success;
        toast.title = stop.current ? `Stopped after ${ok}` : `Verified ${ok} ${ok === 1 ? "address" : "addresses"}`;
      }
    }
  }

  if (!hasApiKey()) {
    return (
      <List searchBarPlaceholder="Filter addresses…">
        <List.EmptyView
          icon={Icon.Key}
          title="Add your Mailvetted API key"
          description="Create a free key at mailvetted.com under My account > API keys, then press Enter to add it."
          actions={
            <ActionPanel>
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const finished = rows.filter((r) => r.result);
  const byState = (s: string) => finished.filter((r) => stateOf(r.result?.state) === s).map((r) => r.email);
  const counts = (Object.keys(STATES) as (keyof typeof STATES)[])
    .map((s) => ({ s, n: byState(s).length }))
    .filter((x) => x.n > 0);

  const bulkActions = (
    <>
      <ActionPanel.Section>
        {rows.some((r) => !r.result) && !running ? (
          <Action
            title={`Verify All (${rows.filter((r) => !r.result).length})`}
            icon={Icon.CheckList}
            onAction={() => verifyAll(rows)}
          />
        ) : null}
        {running ? <Action title="Stop" icon={Icon.Stop} onAction={() => (stop.current = true)} /> : null}
      </ActionPanel.Section>
      {finished.length > 0 ? (
        <ActionPanel.Section title="Copy">
          <Action.CopyToClipboard
            title="Copy Deliverable Addresses"
            content={byState("deliverable").join("\n")}
            shortcut={{
              macOS: { modifiers: ["cmd", "shift"], key: "d" },
              Windows: { modifiers: ["ctrl", "shift"], key: "d" },
            }}
          />
          <Action.CopyToClipboard
            title="Copy Undeliverable Addresses"
            content={byState("undeliverable").join("\n")}
            shortcut={{
              macOS: { modifiers: ["cmd", "shift"], key: "u" },
              Windows: { modifiers: ["ctrl", "shift"], key: "u" },
            }}
          />
          <Action.CopyToClipboard
            title="Copy Results as CSV"
            content={csv(rows)}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        </ActionPanel.Section>
      ) : null}
    </>
  );

  const summary = counts.map((c) => `${c.n} ${STATES[c.s].label.toLowerCase()}`).join(" · ");
  const sectionTitle =
    found > MAX_ADDRESSES ? `First ${MAX_ADDRESSES} of ${found} addresses` : `${rows.length} addresses`;

  return (
    <List isLoading={isLoading || running} searchBarPlaceholder="Filter addresses…">
      <List.EmptyView
        icon={Icon.Clipboard}
        title="No email addresses found"
        description="Copy or select text that contains email addresses (a list, a CSV column, a signature), then open this command again."
      />
      <List.Section title={sectionTitle} subtitle={summary}>
        {rows.map((row) => {
          const s = row.result ? STATES[stateOf(row.result.state)] : undefined;
          return (
            <List.Item
              key={row.email}
              icon={
                s?.icon ??
                (row.error
                  ? { source: Icon.ExclamationMark, tintColor: Color.Red }
                  : row.running
                    ? Icon.CircleProgress
                    : Icon.Circle)
              }
              title={row.email}
              subtitle={
                row.result
                  ? reasonText(row.result.reason)
                  : (row.error ?? (row.running ? "Verifying…" : "Not verified yet"))
              }
              accessories={
                row.result && s
                  ? [
                      ...(row.result.did_you_mean
                        ? [{ text: `→ ${row.result.did_you_mean}`, tooltip: "Did you mean" }]
                        : []),
                      { tag: { value: s.label, color: s.color } },
                      { text: String(row.result.score ?? 0), tooltip: "Score out of 100" },
                    ]
                  : []
              }
              actions={
                <ActionPanel>
                  {row.result ? (
                    <Action.Push
                      title="Show Result"
                      icon={Icon.Eye}
                      target={
                        <SavedDetail result={row.result} verifiedAt={row.verifiedAt ?? 0} onVerified={applyResult} />
                      }
                    />
                  ) : (
                    <Action.Push
                      title="Verify This Address"
                      icon={Icon.MagnifyingGlass}
                      target={<ResultDetail email={row.email} onVerified={applyResult} />}
                    />
                  )}
                  {bulkActions}
                  <Action.CopyToClipboard title="Copy Email" content={row.email} />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
