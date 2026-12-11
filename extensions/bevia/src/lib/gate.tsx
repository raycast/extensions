// What every command shows before it can do its work: Bevia isn't open, or Raycast isn't connected to it yet.

import { Action, ActionPanel, Detail, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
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
      await showFailureToast(e, { title: "Not connected" });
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

/** A typed box must hold more than spaces. */
const typed = (line: string) => (v: string | undefined) => (v && v.trim() ? undefined : line);

/** Bevia is open; Raycast has no key for it. One code, typed once. `onDone` gets the new link, or nothing when the
 *  code wasn't needed after all (Bevia closed meanwhile). `title` is set only when this screen is pushed. */
export function Connect({ onDone, title }: { onDone: (link?: Link) => void; title?: string }) {
  const [busy, setBusy] = useState(false);
  const { handleSubmit, itemProps } = useForm<{ code: string }>({
    validation: { code: typed("Type the code Bevia shows") },
    async onSubmit(values) {
      setBusy(true);
      try {
        const link = await connectWithCode(values.code.trim());
        await showToast({ style: Toast.Style.Success, title: "Connected to Bevia" });
        onDone(link);
      } catch (e) {
        if (e instanceof BeviaError && e.link === "closed") onDone();
        else await showFailureToast(e, { title: "Not connected" });
      } finally {
        setBusy(false);
      }
    },
  });

  return (
    <Form
      isLoading={busy}
      navigationTitle={title}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Connect" icon={Icon.Link} onSubmit={handleSubmit} />
          <Action.OpenInBrowser title="Get Bevia" url={GET_BEVIA} />
        </ActionPanel>
      }
    >
      <Form.Description
        title="Connect once"
        text={`In the Bevia app, open ${CODE_PLACE}, and press Show a code. Then type the code here.`}
      />
      <Form.TextField {...itemProps.code} title="Code" placeholder="The code Bevia shows" autoFocus />
    </Form>
  );
}

/** For a screen that holds the person's words: when Bevia no longer knows Raycast's key, `reconnect` opens the code
 *  screen on top, and once connected the screen carries on with the new link. Nothing typed is lost. */
export function useReconnect(initial: Linked): { link: Linked; reconnect: () => void } {
  const { push, pop } = useNavigation();
  const [link, setLink] = useState<Linked>(initial);
  const reconnect = () =>
    push(
      <Connect
        title="Connect Raycast to Bevia"
        onDone={(next) => {
          pop();
          if (next?.state === "linked") setLink(next);
        }}
      />,
    );
  return { link, reconnect };
}

/** True when an error means Bevia no longer knows Raycast's key. */
export const isUnpaired = (e: unknown): boolean => e instanceof BeviaError && e.link === "unpaired";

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
  if (link.state === "unpaired") return <Connect onDone={() => revalidate()} />;
  return children(link, revalidate);
}

/** A line shown in place of a result, with a way to try again. */
export function problemMd(e: unknown): string {
  const line = e instanceof BeviaError ? e.message : "Bevia couldn't answer that just now. Try again in a moment.";
  if (e instanceof BeviaError && e.link === "closed") {
    return `# Open Bevia, then try again\n\nBevia isn't open on this computer.\n\nNo Bevia yet? It is a free app for Mac and Windows: [bevia.co](${GET_BEVIA})`;
  }
  return isUnpaired(e) ? `${line}\n\nPress Enter to connect again. What you typed is kept.` : line;
}

/** One box to type into, used when a command has nothing to start from. */
export function TextForm(props: {
  title: string;
  placeholder: string;
  submit: string;
  onSubmit: (text: string) => void;
}) {
  const { handleSubmit, itemProps } = useForm<{ text: string }>({
    validation: { text: typed("Type something first") },
    onSubmit: (v) => props.onSubmit(v.text.trim()),
  });
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title={props.submit} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextArea {...itemProps.text} title={props.title} placeholder={props.placeholder} autoFocus />
    </Form>
  );
}
