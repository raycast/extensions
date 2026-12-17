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
import { useEffect, useRef, useState } from "react";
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
  cleaned?: Snapshot;
}
async function activePath() {
  return discoverConfig(
    getPreferenceValues<{ configPath?: string }>().configPath,
  );
}
function ReportForm({
  session,
  onDone,
}: {
  session: Session;
  onDone: (s: Session) => Promise<void>;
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
  onDone: (s: Session) => Promise<void>;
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
                await showToast({
                  style: Toast.Style.Failure,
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
                const cleaned = await saveConfig(
                  session.plan.snapshot,
                  cleanupText(session.plan, results),
                );
                await onDone({ ...session, cleaned });
                await showToast({
                  style: Toast.Style.Success,
                  title: "Confirmed bindings disabled",
                  message:
                    "Backup saved beside TOML. Test the shortcuts now; Restore is available.",
                });
                pop();
                pop();
              } catch (e) {
                await showToast({
                  style: Toast.Style.Failure,
                  title: "Migration Not Completed",
                  message: String(e),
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
  const [session, setSession] = useState<Session>();
  const [error, setError] = useState<string>();
  const busy = useRef(false);
  async function persist(s: Session) {
    await LocalStorage.setItem(storageKey, JSON.stringify(s));
    setSession(s);
  }
  async function fresh() {
    const plan = createPlan(await loadConfig(await activePath()));
    await persist({ plan });
    setError(undefined);
  }
  useEffect(() => {
    void (async () => {
      try {
        const saved = await LocalStorage.getItem<string>(storageKey);
        if (saved) setSession(JSON.parse(saved));
        else await fresh();
      } catch (e) {
        setError(String(e));
      }
    })();
  }, []);
  const prompt = session ? migrationPrompt(session.plan) : "";
  const markdown = session
    ? `# Migrate Paneru Keybindings\n\n${session.cleaned ? "**Cleanup completed. Test your shortcuts now. Restore is available below.**" : "1. Copy the migration prompt into Raycast AI Chat and mention @raycast-settings.\n2. Have AI inspect capabilities, assign supported hotkeys, and read them back.\n3. Import its JSON report and review the exact assignments before disabling Paneru bindings."}\n\nThe session is saved locally so you can leave Raycast and return. Only binding mappings are exported, not the rest of your configuration.\n\nConfiguration: ${session.plan.snapshot.path}\n\n${session.plan.rows.map((r) => `- **${r.title}**: \`${r.chord}\`${r.reason ? ` — skipped: ${r.reason}` : ""}`).join("\n")}\n\nNo verified hotkey tools? Leave Paneru bindings intact and use manual assignment.\n\n${error ?? ""}`
    : `# Cannot Prepare Migration\n\n${error ?? "Loading…"}`;
  return (
    <Detail
      isLoading={!session && !error}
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
              target={<ReportForm session={session} onDone={persist} />}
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
                  setError(String(e));
                } finally {
                  busy.current = false;
                }
              }}
            />
          )}
          <Action
            title="Create Fresh Migration Plan"
            onAction={async () => {
              if (busy.current) return;
              if (
                session &&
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
              } catch (e) {
                setError(String(e));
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
