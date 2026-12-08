// What every command shows before it can do its work: Bevia isn't open, or Raycast isn't connected to it yet.

import { Action, ActionPanel, Detail, Form, Icon, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import {
  BeviaError,
  CODE_PLACE,
  connectWithCode,
  connectWithHandoff,
  GET_BEVIA,
  resolveLink,
  type Link,
  type Linked,
} from "./link";

/** What the Bevia app hands over when its Connect button opens Raycast: this World's port and a one-time value. */
export interface Handoff {
  port: number;
  code: string;
}
export function handoffOf(context: unknown): Handoff | undefined {
  const h = (context as { bevia_connect?: { port?: unknown; code?: unknown } } | null | undefined)?.bevia_connect;
  return h && Number.isInteger(h.port) && typeof h.code === "string" && h.code ? (h as Handoff) : undefined;
}

/** Where things stand, after finishing a connection the Bevia app started, when there is one. */
async function settle(handoff?: Handoff): Promise<Link> {
  if (handoff) {
    try {
      const link = await connectWithHandoff(handoff.port, handoff.code);
      await showToast({ style: Toast.Style.Success, title: "Connected to Bevia" });
      return link;
    } catch (e) {
      const message = e instanceof BeviaError ? e.message : undefined;
      await showToast({ style: Toast.Style.Failure, title: "Not connected", message });
    }
  }
  return resolveLink();
}

/** Bevia isn't answering on this computer. */
export function Closed({ onRetry }: { onRetry: () => void }) {
  return (
    <Detail
      markdown={`# Open Bevia, then try again\n\nBevia isn't open on this computer.\n\nNo Bevia yet? It is a free app for Mac and Windows: [bevia.co](${GET_BEVIA})`}
      actions={
        <ActionPanel>
          <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />
          <Action.OpenInBrowser title="Get Bevia" url={GET_BEVIA} />
        </ActionPanel>
      }
    />
  );
}

/** Bevia is open; Raycast has no key for it. One code, typed once. */
export function Connect({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  async function submit(values: { code: string }) {
    const code = values.code.trim();
    if (!code) {
      setError("Type the code Bevia shows");
      return;
    }
    setBusy(true);
    try {
      await connectWithCode(code);
      await showToast({ style: Toast.Style.Success, title: "Connected to Bevia" });
      onDone();
    } catch (e) {
      const line = e instanceof BeviaError ? e.message : "Bevia didn't accept that code.";
      if (e instanceof BeviaError && e.link === "closed") onDone();
      else await showToast({ style: Toast.Style.Failure, title: "Not connected", message: line });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Form
      isLoading={busy}
      navigationTitle="Connect Raycast to Bevia"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Connect" icon={Icon.Link} onSubmit={submit} />
          <Action.OpenInBrowser title="Get Bevia" url={GET_BEVIA} />
        </ActionPanel>
      }
    >
      <Form.Description
        title="Connect once"
        text={`In the Bevia app, open ${CODE_PLACE}, and press Show a code. Then type the code here.`}
      />
      <Form.TextField
        id="code"
        title="Code"
        placeholder="The code Bevia shows"
        error={error}
        onChange={() => setError(undefined)}
        autoFocus
      />
    </Form>
  );
}

/** Runs a command's own screen once Bevia is open and connected. */
export function Gate({
  children,
  handoff,
}: {
  children: (link: Linked, recheck: () => void) => React.JSX.Element;
  handoff?: Handoff;
}) {
  // The one-time value is used on the first look only; later looks just ask where things stand.
  const [first, setFirst] = useState(true);
  const { data: link, isLoading, revalidate: again } = usePromise(settle, [first ? handoff : undefined]);
  const revalidate = () => (first && handoff ? setFirst(false) : again());
  if (!link) return isLoading ? <Detail isLoading markdown="" /> : <Closed onRetry={revalidate} />;
  if (link.state === "closed") return <Closed onRetry={revalidate} />;
  if (link.state === "unpaired") return <Connect onDone={revalidate} />;
  return children(link, revalidate);
}

/** A line shown in place of a result, with a way to try again. */
export function problemMd(e: unknown): string {
  const line = e instanceof BeviaError ? e.message : "Bevia couldn't answer that just now. Try again in a moment.";
  return e instanceof BeviaError && e.link === "closed"
    ? `# Open Bevia, then try again\n\nBevia isn't open on this computer.\n\nNo Bevia yet? It is a free app for Mac and Windows: [bevia.co](${GET_BEVIA})`
    : line;
}

/** One box to type into, used when a command has nothing to start from. */
export function TextForm(props: {
  title: string;
  placeholder: string;
  submit: string;
  onSubmit: (text: string) => void;
}) {
  const [error, setError] = useState<string | undefined>();
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={props.submit}
            onSubmit={(v: { text: string }) => {
              const text = v.text.trim();
              if (text) props.onSubmit(text);
              else setError("Type something first");
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="text"
        title={props.title}
        placeholder={props.placeholder}
        error={error}
        onChange={() => setError(undefined)}
        autoFocus
      />
    </Form>
  );
}
