import {
  Action,
  ActionPanel,
  Form,
  Icon,
  Toast,
  getPreferenceValues,
  getSelectedFinderItems,
  open,
  popToRoot,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { readFile, stat } from "node:fs/promises";
import { basename } from "node:path";
import { call } from "./lib/api";
import {
  MAX_MB,
  appLink,
  checkForm,
  envelopeData,
  isPdf,
  sentWords,
  titleFromPath,
  words,
  type Signer,
} from "./lib/logic";

interface Values {
  file: string[];
  title: string;
  name1: string;
  email1: string;
  name2: string;
  email2: string;
  message: string;
}

export default function SendPdf() {
  const [file, setFile] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  // Set at once, unlike state, so a second key press during a send cannot send the document twice.
  const sending = useRef(false);
  const { pop } = useNavigation();

  // A PDF selected in Finder or File Explorer is used at once.
  useEffect(() => {
    getSelectedFinderItems()
      .then((items) => {
        const pdf = items.find((i) => /\.pdf$/i.test(i.path));
        if (pdf) {
          setFile([pdf.path]);
          setTitle((t) => t || titleFromPath(pdf.path));
        }
      })
      .catch(() => undefined);
  }, []);

  async function submit(v: Values, send: boolean) {
    const signers: Signer[] = [
      { name: v.name1, email: v.email1 },
      { name: v.name2, email: v.email2 },
    ];
    const problems = checkForm({ file: v.file[0], title: v.title, signers, message: v.message });
    setErrors(problems);
    if (Object.keys(problems).length || sending.current) return;
    sending.current = true;
    setBusy(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: send ? "Sending…" : "Making the draft…" });
    let id: string;
    try {
      const path = v.file[0];
      if ((await stat(path)).size > MAX_MB * 1024 * 1024) throw new Error(`The PDF is larger than ${MAX_MB} MB.`);
      const bytes = await readFile(path);
      if (!isPdf(bytes)) throw new Error("This file is not a PDF.");
      const fd = new FormData();
      // A plain text part: the API reads a Blob here as a file and refuses it.
      fd.append("data", JSON.stringify(envelopeData({ title: v.title, signers, message: v.message }, send)));
      fd.append("file", new Blob([bytes], { type: "application/pdf" }), basename(path));
      id = (await call<{ id: string }>("POST", "/envelopes", fd)).id;
    } catch (e) {
      toast.style = Toast.Style.Failure;
      toast.title = send ? "Not sent" : "No draft made";
      toast.message = e instanceof Error ? e.message : String(e);
      sending.current = false;
      setBusy(false);
      return;
    }
    // The request exists from here on, so nothing below may say that it was not sent.
    const link = appLink(id, !send);
    const said = sentWords(getPreferenceValues<Preferences>().apiKey);
    toast.style = Toast.Style.Success;
    toast.title = send ? said.sent : "Draft made";
    toast.message = send ? said.sentLine : "Place the fields in ZuvoSign, then send.";
    toast.primaryAction = { title: "Open in ZuvoSign", onAction: () => open(link) };
    try {
      if (send) await popToRoot({ clearSearchBar: true });
      else {
        await open(link);
        pop();
      }
    } catch {
      // The toast has the link.
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Send for Signature"
            icon={Icon.Envelope}
            onSubmit={(v: Values) => submit(v, true)}
          />
          <Action.SubmitForm
            title="Place Fields in ZuvoSign"
            icon={Icon.Pencil}
            onSubmit={(v: Values) => submit(v, false)}
          />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="file"
        title="PDF"
        allowMultipleSelection={false}
        canChooseDirectories={false}
        value={file}
        error={errors.file}
        onChange={(f) => {
          setFile(f);
          if (f[0] && !title) setTitle(titleFromPath(f[0]));
        }}
      />
      <Form.TextField
        id="title"
        title="Title"
        placeholder="Harbor Lane lease"
        value={title}
        error={errors.title}
        onChange={setTitle}
      />
      <Form.Separator />
      <Form.TextField id="name1" title="Signer" placeholder="Name" error={errors.name1} />
      <Form.TextField id="email1" title="Email" placeholder="name@example.com" error={errors.email1} />
      <Form.TextField id="name2" title="Second Signer" placeholder="Optional" error={errors.name2} />
      <Form.TextField id="email2" title="Email" placeholder="Optional" error={errors.email2} />
      <Form.Separator />
      <Form.TextArea id="message" title="Message" placeholder="Optional. Shown in the email." error={errors.message} />
      <Form.Description
        text={`Send for Signature puts a signature box and a date for each person at the bottom of the last page. To place them yourself, use Place Fields in ZuvoSign (${words(process.platform).secondKeys}).`}
      />
    </Form>
  );
}
