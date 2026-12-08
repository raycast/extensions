// Keep in Bevia: the selected text, or something typed. Typed words are the person's own. Selecting text doesn't
// make someone its author, so a selection is kept once the person says whose it is.

import {
  Action,
  ActionPanel,
  BrowserExtension,
  environment,
  Form,
  getFrontmostApplication,
  getSelectedText,
  Icon,
  popToRoot,
  showToast,
  Toast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { useState } from "react";
import { Gate } from "./lib/gate";
import { BeviaError, tool, type Linked } from "./lib/link";
import { keepLine, keepTurnFor, type KeepWho } from "./lib/replies";

/** The web page a selection was made on: its address and its name. */
interface Page {
  url: string;
  title: string;
}
interface Selected {
  text: string;
  page: Page | null;
  /** The selection was made in a browser, but its page couldn't be read. */
  pageMissed: boolean;
}

const BROWSERS = /\b(safari|chrome|chromium|arc|edge|brave|firefox|vivaldi|opera|orion|zen|dia)\b/i;

/** The active tab of the browser in front, through Raycast's own browser extension. Null when there is none to read. */
async function pageInFront(): Promise<{ page: Page | null; missed: boolean }> {
  let inBrowser = false;
  try {
    const app = await getFrontmostApplication();
    inBrowser = BROWSERS.test(`${app.name} ${app.bundleId ?? ""}`);
  } catch {
    return { page: null, missed: false };
  }
  if (!inBrowser) return { page: null, missed: false };
  try {
    if (!environment.canAccess(BrowserExtension)) return { page: null, missed: true };
    const tab = (await BrowserExtension.getTabs()).find((t) => t.active);
    const url = (tab?.url ?? "").trim();
    if (!/^https?:\/\//i.test(url)) return { page: null, missed: true };
    return { page: { url, title: (tab?.title ?? "").trim() }, missed: false };
  } catch {
    return { page: null, missed: true };
  }
}

async function selection(): Promise<Selected> {
  let text = "";
  try {
    text = (await getSelectedText()).trim();
  } catch {
    text = "";
  }
  if (!text) return { text, page: null, pageMissed: false };
  const { page, missed } = await pageInFront();
  return { text, page, pageMissed: missed };
}

function KeepForm({ link, from }: { link: Linked; from: Selected }) {
  const selected = from.text;
  const page = from.page;
  const [busy, setBusy] = useState(false);
  const [who, setWho] = useState<string>(selected ? "" : "me");
  const [textError, setTextError] = useState<string | undefined>();
  const [whoError, setWhoError] = useState<string | undefined>();

  async function submit(v: { text: string; name?: string }) {
    const text = v.text.trim();
    if (!text) return setTextError("Type or paste what to keep");
    if (!who) return setWhoError("Say who wrote this");
    setBusy(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Keeping in Bevia" });
    try {
      const rpc = await tool(link, "bevia_keep", {
        source_platform: "raycast",
        thread_id: `raycast-keep:${randomUUID()}`,
        conversation: [{ ...keepTurnFor(who as KeepWho, v.name), text, emitted_at: new Date().toISOString() }],
        // The page the passage was selected on, as this keep's link. Each keep stays its own.
        ...(page ? { source_url: page.url, ...(page.title ? { source_title: page.title } : {}) } : {}),
      });
      const kept = keepLine(rpc);
      toast.style = kept.ok ? Toast.Style.Success : Toast.Style.Failure;
      toast.title = kept.ok ? kept.line : "Not kept";
      toast.message = kept.ok ? undefined : kept.line;
      if (kept.ok) await popToRoot();
    } catch (e) {
      toast.style = Toast.Style.Failure;
      toast.title = "Not kept";
      toast.message = e instanceof BeviaError ? e.message : "Bevia couldn't keep that just now. Try again in a moment.";
    } finally {
      setBusy(false);
    }
  }

  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Keep in Bevia" icon={Icon.Plus} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="text"
        title="Keep"
        placeholder="A decision, a reason, a note to yourself"
        defaultValue={selected}
        error={textError}
        onChange={() => setTextError(undefined)}
      />
      <Form.Dropdown
        id="who"
        title="Who Wrote This"
        value={who}
        error={whoError}
        onChange={(w) => {
          setWho(w);
          setWhoError(undefined);
        }}
      >
        {selected ? <Form.Dropdown.Item value="" title="Choose…" /> : null}
        <Form.Dropdown.Item value="me" title="Me" />
        <Form.Dropdown.Item value="me_and_ai" title="Me and an AI" />
        <Form.Dropdown.Item value="someone_else" title="Someone Else" />
      </Form.Dropdown>
      {who === "someone_else" ? <Form.TextField id="name" title="Their Name" placeholder="Optional" /> : null}
      {page ? <Form.Description title="From" text={page.title ? `${page.title}\n${page.url}` : page.url} /> : null}
      {from.pageMissed ? (
        <Form.Description
          title=""
          text="Kept without the page's link. Raycast's browser extension is needed to read which page this is from."
        />
      ) : null}
    </Form>
  );
}

function Start({ link }: { link: Linked }) {
  const { data, isLoading } = usePromise(selection);
  if (isLoading || data === undefined) return <Form isLoading />;
  return <KeepForm link={link} from={data} />;
}

export default function Command() {
  return <Gate>{(link) => <Start link={link} />}</Gate>;
}
