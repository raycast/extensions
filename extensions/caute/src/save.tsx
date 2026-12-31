import { randomUUID } from "node:crypto";
import { Action, ActionPanel, Form, popToRoot, showToast, Toast } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { clipboard, currentPage, type Page, selectedFiles, selectedWords } from "./lib/here";
import { tags as everyTag } from "./lib/library";
import { keyKeeper, type Saved, save, type Thing, thingOf, writeNote } from "./lib/save";
import { inWords, openAction, sayWhyNot } from "./lib/say";
import { api } from "./lib/session";
import { SpaceField } from "./lib/SpaceField";

type From = "page" | "words" | "files" | "clipboard" | "other";
interface Values {
  tags: string[];
  note: string;
  space: string;
}

export default function Save() {
  const [here, setHere] = useState<{ page: Page | null; words: string | null; files: string[] }>();
  const [from, setFrom] = useState<From>("other");
  const [content, setContent] = useState("");
  const [files, setFiles] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const keyFor = useRef(keyKeeper(randomUUID)).current;
  const { data: tags } = useCachedPromise(() => everyTag(api), [], { onError: () => {} });

  useEffect(() => {
    (async () => {
      const [page, words, picked] = await Promise.all([currentPage(), selectedWords(), selectedFiles()]);
      setHere({ page, words, files: picked });
      await choose(picked.length ? "files" : page ? "page" : words ? "words" : "clipboard", {
        page,
        words,
        files: picked,
      });
    })();
  }, []);

  async function choose(next: From, found = here) {
    if (!found) return;
    setFrom(next);
    if (next === "clipboard") {
      const copied = await clipboard();
      setContent(copied.text);
      setFiles(copied.files);
      return;
    }
    setContent(next === "page" ? (found.page?.url ?? "") : next === "words" ? (found.words ?? "") : "");
    setFiles(next === "files" ? found.files : []);
  }

  async function submit(values: Values) {
    if (saving) return;
    const words = thingOf(content);
    const things: Thing[] = [...(words ? [words] : []), ...files.map((file) => ({ file }))];
    if (!things.length) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Nothing to save",
        message: "Add an address, words or a file",
      });
      return;
    }
    setSaving(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Saving to Caute" });
    // The page the words came from goes with them, unless they were changed into something else.
    const page = from === "words" && content === here?.words ? (here?.page ?? undefined) : undefined;
    const extras = { tags: values.tags, spaceId: values.space || undefined, page };
    const saved: Saved[] = [];
    try {
      for (const thing of things) {
        saved.push(await save(api, thing, extras, keyFor(thing, extras)));
      }
    } catch (error) {
      setSaving(false);
      toast.style = Toast.Style.Failure;
      toast.title = saved.length ? `Saved ${saved.length} of ${things.length}` : "Not saved";
      toast.message = inWords(error);
      return;
    }
    const note = values.note.trim();
    if (note) {
      try {
        await writeNote(api, note, { itemId: saved[0].id }, keyFor({ note }, saved[0].id));
      } catch (error) {
        setSaving(false);
        await sayWhyNot("Saved, but your note wasn't", error);
        return;
      }
    }
    toast.style = Toast.Style.Success;
    toast.title =
      saved.length > 1
        ? `Saved ${saved.length} things to Caute`
        : saved[0].duplicate
          ? "Already in Caute"
          : "Saved to Caute";
    toast.primaryAction = openAction(saved[0].id);
    await popToRoot();
  }

  return (
    <Form
      isLoading={!here || saving}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save to Caute" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="from" title="From" value={from} onChange={(value) => void choose(value as From)}>
        {here?.page && <Form.Dropdown.Item value="page" title={here.page.title || "The page you're on"} />}
        {here?.words && <Form.Dropdown.Item value="words" title="Selected text" />}
        {here && here.files.length > 0 && <Form.Dropdown.Item value="files" title="Files selected in Finder" />}
        <Form.Dropdown.Item value="clipboard" title="Clipboard" />
        <Form.Dropdown.Item value="other" title="Something else" />
      </Form.Dropdown>
      <Form.TextArea
        id="content"
        title="Page or Words"
        placeholder="An address, or anything you want to keep"
        value={content}
        onChange={setContent}
      />
      <Form.FilePicker id="files" title="Files" value={files} onChange={setFiles} />
      <Form.Separator />
      <Form.TagPicker id="tags" title="Tags" info="These wait in Caute as suggestions until you accept them.">
        {(tags ?? []).map((tag) => (
          <Form.TagPicker.Item key={tag.id} value={tag.path} title={tag.path} />
        ))}
      </Form.TagPicker>
      <Form.TextArea id="note" title="Note" placeholder="Why you're keeping it, if you like" />
      <SpaceField />
    </Form>
  );
}
