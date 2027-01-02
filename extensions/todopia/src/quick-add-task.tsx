import {
  Action,
  ActionPanel,
  Form,
  Icon,
  List,
  LocalStorage,
  openCommandPreferences,
  showHUD,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { randomUUID } from "node:crypto";
import { useCallback, useEffect, useState } from "react";
import { Capture, newCapture } from "./lib/capture";
import { deps, queue, signedIn } from "./lib/raycast";
import { Report, send } from "./lib/send";
import { quickAddWords, sendNowWords, waitingWords } from "./lib/words";

/** How long Quick Add waits for another run's lease before leaving its capture to it. */
const WAIT_MS = 5_000;
/** How long a signed-in add keeps Raycast open before it closes saying the task is saved (the send goes on). */
const CLOSE_AFTER_MS = 4_000;
/** Set once the hotkey hint has been shown (after the first task added). */
const HINT_KEY = "hotkey-hint-shown";

export default function QuickAddTask() {
  const [text, setText] = useState("");
  const [waiting, setWaiting] = useState<Capture[]>([]);
  const [busy, setBusy] = useState(true);
  const [hint, setHint] = useState(false);

  const refresh = useCallback(async () => setWaiting(await queue.list()), []);

  // Opening Quick Add sends what earlier runs left in the queue, quietly: no sign-in, nothing to the clipboard.
  useEffect(() => {
    (async () => {
      const left = await queue.list();
      setWaiting(left);
      if (left.length > 0) {
        await send(deps(false));
        await refresh();
      }
    })()
      .catch((e: Error) =>
        showToast({ style: Toast.Style.Failure, title: "Couldn't read the saved tasks", message: e.message }),
      )
      .finally(() => setBusy(false));
  }, [refresh]);

  const add = useCallback(
    async (title: string, notes?: string) => {
      const c = newCapture(title, notes, Date.now(), randomUUID());
      if (!c) {
        await showToast({ style: Toast.Style.Failure, title: "Type a task first" });
        return;
      }
      // Kept before anything else: from here on the capture survives a failed send, a closed Raycast, a restart.
      await queue.put(c);
      setBusy(true);
      const report = await sendFor();
      if (report === "saved") {
        // Still sending: the capture is marked, so a send cut short here is checked before it is sent again.
        await showHUD(quickAddWords(c.id, { added: [], refused: [], stop: "offline" }));
        return;
      }
      if (report.added.some((a) => a.id === c.id) && !(await LocalStorage.getItem(HINT_KEY))) {
        await LocalStorage.setItem(HINT_KEY, true);
        setText("");
        setHint(true);
        await refresh();
        setBusy(false);
        await showToast({ style: Toast.Style.Success, title: quickAddWords(c.id, report) });
        return;
      }
      await showHUD(quickAddWords(c.id, report));
    },
    [refresh],
  );

  const sendNow = useCallback(async () => {
    setBusy(true);
    const report = await send(deps(true));
    await refresh();
    setBusy(false);
    await showToast({ style: report.stop ? Toast.Style.Failure : Toast.Style.Success, title: sendNowWords(report) });
  }, [refresh]);

  const title = text.trim();
  return (
    <List
      isLoading={busy}
      filtering={false}
      searchText={text}
      onSearchTextChange={setText}
      searchBarPlaceholder="Add a task to your Inbox…"
    >
      {title !== "" && (
        <List.Item
          icon={Icon.PlusCircle}
          title={title}
          subtitle="Add to Inbox"
          actions={
            <ActionPanel>
              <Action title="Add to Inbox" icon={Icon.PlusCircle} onAction={() => add(text)} />
              <Action.Push title="Add with Notes…" icon={Icon.Text} target={<NotesForm title={text} onAdd={add} />} />
            </ActionPanel>
          }
        />
      )}
      {hint && (
        <List.Item
          icon={Icon.Keyboard}
          title="Set a hotkey to add tasks from anywhere"
          subtitle="⌘⇧A, like TickTick"
          actions={
            <ActionPanel>
              <Action title="Set Hotkey" icon={Icon.Keyboard} onAction={openCommandPreferences} />
              <Action title="Not Now" icon={Icon.XMarkCircle} onAction={() => setHint(false)} />
            </ActionPanel>
          }
        />
      )}
      {waiting.length > 0 && (
        <List.Section title={waitingWords(waiting.length)}>
          {waiting.map((c) => (
            <List.Item
              key={c.id}
              icon={Icon.Clock}
              title={c.title}
              subtitle={c.notes}
              actions={
                <ActionPanel>
                  <Action title="Send Now" icon={Icon.Upload} onAction={sendNow} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
      {title === "" && !hint && waiting.length === 0 && (
        <List.EmptyView
          icon={Icon.PlusCircle}
          title="Type a task and press ↵"
          description="It goes to your todopia Inbox."
        />
      )}
    </List>
  );
}

/** NotesForm adds the task with notes (⌘↵, the form's submit). */
function NotesForm(props: { title: string; onAdd: (title: string, notes?: string) => Promise<void> }) {
  const { pop } = useNavigation();
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Add to Inbox"
            icon={Icon.PlusCircle}
            onSubmit={async (v: { title: string; notes: string }) => {
              pop();
              await props.onAdd(v.title, v.notes);
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField id="title" title="Task" defaultValue={props.title} />
      <Form.TextArea id="notes" title="Notes" autoFocus />
    </Form>
  );
}

/**
 * sendFor sends the queue for capture c's add: waiting for another run's lease up to WAIT_MS, and — when signed in —
 * closing after CLOSE_AFTER_MS with "saved" rather than keep Raycast open on a slow network. Signing in takes the
 * person's time in the browser, so a first add waits for it.
 */
async function sendFor(): Promise<Report | "saved"> {
  const run = async () => {
    const d = deps(true);
    let report = await send(d);
    for (const until = Date.now() + WAIT_MS; report.stop === "busy" && Date.now() < until;) {
      await new Promise((r) => setTimeout(r, 250));
      report = await send(d);
    }
    return report;
  };
  if (!(await signedIn())) return run();
  const late = new Promise<"saved">((r) => setTimeout(() => r("saved"), CLOSE_AFTER_MS));
  return Promise.race([run(), late]);
}
