import {
  Action,
  ActionPanel,
  Detail,
  Form,
  LocalStorage,
  confirmAlert,
  getPreferenceValues,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import {
  createPlan,
  migrationPrompt,
  reviewReport,
  cleanupText,
  MigrationPlan,
  VerifiedRow,
} from "./lib/migration";
import {
  discoverConfig,
  loadConfig,
  saveConfig,
  Snapshot,
} from "./lib/config-file";
const storageKey = "paneru-keybinding-migration-v1";
interface Session {
  plan: MigrationPlan;
  pending?: Snapshot;
  cleaned?: Snapshot;
}
async function persist(session: Session) {
  await LocalStorage.setItem(storageKey, JSON.stringify(session));
}
async function fresh() {
  const plan = createPlan(await loadConfig(await activePath()));
  await persist({ plan });
  return { plan };
}
async function loadSession(): Promise<Session> {
  const saved = await LocalStorage.getItem<string>(storageKey);
  if (!saved) return fresh();
  const { plan, pending, cleaned }: Session = JSON.parse(saved);
  const expected = pending ?? cleaned;
  if (!expected) return { plan };

  // Either write may have finished before its storage update failed.
  const current = await loadConfig(await activePath());
  if (current.path !== plan.snapshot.path || current.path !== expected.path)
    throw new Error("Active configuration path changed.");
  if (current.text === plan.snapshot.text) return { plan };
  if (current.text === expected.text) return { plan, cleaned: expected };
  throw new Error(
    "Configuration changed. Check the TOML and its backup before creating a fresh plan.",
  );
}
async function activePath() {
  return discoverConfig(getPreferenceValues<Preferences>().configPath);
}
function ReportForm({
  session,
  onDone,
}: {
  session: Session;
  onDone: () => void;
}) {
  const [raw, setRaw] = useState("");
  const [error, setError] = useState<string>();
  const { push } = useNavigation();
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Review Migration Report"
            onSubmit={() => {
              try {
                const results = reviewReport(session.plan, raw);
                push(
                  <Review
                    session={session}
                    results={results}
                    onDone={onDone}
                  />,
                );
              } catch (e) {
                setError(String(e));
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Paste Raycast AI's JSON report. This extension validates its contents but cannot independently authenticate AI tool evidence. The next step requires your confirmation of the actual settings readback." />
      <Form.TextArea
        id="report"
        title="Readback Report"
        placeholder="Paste the JSON readback report from Raycast AI here"
        value={raw}
        onChange={(v) => {
          setRaw(v);
          setError(undefined);
        }}
        error={error}
      />
    </Form>
  );
}
function Review({
  session,
  results,
  onDone,
}: {
  session: Session;
  results: VerifiedRow[];
  onDone: () => void;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const busy = useRef(false);
  const { pop } = useNavigation();
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Disable Confirmed Paneru Bindings"
            onSubmit={async () => {
              if (busy.current) return;
              if (!confirmed) {
                await showFailureToast(undefined, {
                  title: "Confirm Actual Settings Readback First",
                });
                return;
              }
              busy.current = true;
              try {
                if ((await activePath()) !== session.plan.snapshot.path)
                  throw new Error(
                    "Active configuration path changed. Create a new migration plan.",
                  );
                const { plan } = session;
                const text = cleanupText(plan, results);
                try {
                  await persist({
                    plan,
                    pending: { path: plan.snapshot.path, text },
                  });
                  const cleaned = await saveConfig(plan.snapshot, text);
                  await persist({ plan, cleaned });
                } finally {
                  onDone();
                }
                pop();
                pop();
                await showToast({
                  style: Toast.Style.Success,
                  title: "Confirmed bindings disabled",
                  message:
                    "Backup saved beside TOML. Test the shortcuts now; Restore is available.",
                });
              } catch (e) {
                await showFailureToast(e, {
                  title: "Check Migration Status Before Retrying",
                });
              } finally {
                busy.current = false;
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        title="Assignments to Disable"
        text={results
          .map((r) => {
            const row = session.plan.rows.find((x) => x.id === r.rowId)!;
            return `${row.binding}: ${row.chord} → ${row.title}\nReadback via ${r.readback.tool}: ${r.readback.evidence}`;
          })
          .join("\n\n")}
      />
      <Form.Description text="Only these individual Paneru shortcuts will be removed. Other shortcuts, including remaining array entries, stay intact. A report is not proof by itself. Check Raycast's actual final settings/tool readback. Keyboard behavior must be tested after disabling Paneru to avoid both handlers firing." />
      <Form.Checkbox
        id="confirmed"
        label="I checked the actual final Raycast settings readback for every listed command and shortcut"
        value={confirmed}
        onChange={setConfirmed}
      />
    </Form>
  );
}
export default function MigrateKeybindings() {
  const { data, error, isLoading, revalidate } = usePromise(loadSession);
  const session = isLoading || error ? undefined : data;
  const busy = useRef(false);
  const prompt = session ? migrationPrompt(session.plan) : "";
  const markdown = session
    ? `# Migrate Paneru Keybindings\n\n${session.cleaned ? "**Cleanup completed. Test your shortcuts now. Restore is available below.**" : "1. Copy the migration prompt into Raycast AI Chat and mention @raycast-settings.\n2. Have AI inspect capabilities, assign supported hotkeys, and read them back.\n3. Import its JSON report and review the exact assignments before disabling Paneru bindings."}\n\nThe session is saved locally so you can leave Raycast and return. Only binding mappings are exported, not the rest of your configuration.\n\nConfiguration: ${session.plan.snapshot.path}\n\n${session.plan.rows.map((r) => `- **${r.title}**: \`${r.chord}\`${r.reason ? ` — skipped: ${r.reason}` : ""}`).join("\n")}\n\nNo verified hotkey tools? Leave Paneru bindings intact and use manual assignment.\n\n${error ?? ""}`
    : `# Cannot Prepare Migration\n\n${error ?? "Loading…"}`;
  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      actions={
        <ActionPanel>
          {session && !session.cleaned && (
            <Action.CopyToClipboard
              title="Copy AI Migration Prompt"
              content={prompt}
            />
          )}
          {session && !session.cleaned && (
            <Action.Push
              title="Import Readback Report"
              target={<ReportForm session={session} onDone={revalidate} />}
            />
          )}
          {session?.cleaned && (
            <Action
              title="Restore Paneru Bindings"
              onAction={async () => {
                if (busy.current) return;
                busy.current = true;
                try {
                  if ((await activePath()) !== session.cleaned!.path)
                    throw new Error("Active configuration path changed.");
                  await saveConfig(
                    session.cleaned!,
                    session.plan.snapshot.text,
                  );
                  await persist({ plan: session.plan });
                  await showToast({
                    title: "Paneru bindings restored",
                    message: "Disable duplicate Raycast hotkeys if needed.",
                  });
                } catch (e) {
                  await showFailureToast(e, { title: "Check Restore Status" });
                } finally {
                  revalidate();
                  busy.current = false;
                }
              }}
            />
          )}
          <Action
            title="Create Fresh Migration Plan"
            onAction={async () => {
              if (busy.current || isLoading) return;
              if (
                (session || error) &&
                !(await confirmAlert({
                  title: "Replace saved migration session?",
                  message:
                    "This discards the session's Restore action. On-disk backups remain.",
                }))
              )
                return;
              busy.current = true;
              try {
                await fresh();
                revalidate();
              } catch (e) {
                await showFailureToast(e, { title: "Cannot Create Plan" });
              } finally {
                busy.current = false;
              }
            }}
          />
        </ActionPanel>
      }
    />
  );
}
