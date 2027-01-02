import { randomUUID } from "node:crypto";
import { Action, ActionPanel, Form, popToRoot, showToast, Toast } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { clipboard, currentPage, type Page, selectedFiles, selectedWords } from "./lib/here";
import { tags as everyTag } from "./lib/library";
import { firstOf, type From, keyKeeper, type Saved, save, type Thing, thingOf, writeNote } from "./lib/save";
import { inWords, openAction, sayWhyNot } from "./lib/say";
import { api } from "./lib/session";
import { SpaceField } from "./lib/SpaceField";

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
  const { data: tags } = useCachedPromise(() => everyTag(api), [], {
    onError: (error) => void sayWhyNot("Couldn't get your tags", error),
  });

  // Counts what the person does to the form. Anything read slowly is dropped if they did something while it was read.
  const turn = useRef(0);

  useEffect(() => {
    (async () => {
      let refused: unknown;
      const [page, words, picked] = await Promise.all([
        currentPage().catch((error: unknown) => {
          refused = error;
          return null;
        }),
        selectedWords(),
        selectedFiles(),
      ]);
      if (refused) await sayWhyNot("Couldn't see the page you're on", refused);
      const found = { page, words, files: picked };
      setHere(found);
      if (turn.current) return;
      await fill(firstOf(found), found);
    })();
  }, []);

  async function fill(next: From, found = here) {
    const mine = turn.current;
    setFrom(next);
    if (next === "clipboard") {
      try {
        const copied = await clipboard();
        if (turn.current !== mine) return;
        setContent(copied.text);
        setFiles(copied.files);
      } catch (error) {
        if (turn.current === mine) await sayWhyNot("Couldn't read the clipboard", error, "Paste it here instead.");
      }
      return;
    }
    setContent(next === "page" ? (found?.page?.url ?? "") : next === "words" ? (found?.words ?? "") : "");
    setFiles(next === "files" ? (found?.files ?? []) : []);
  }

  // Raycast also calls these for what the form was just given, which isn't the person changing it.
  function choose(next: From) {
    if (next === from) return;
    turn.current++;
    void fill(next);
  }

  function write(next: string) {
    if (next === content) return;
    turn.current++;
    setContent(next);
  }

  function pick(next: string[]) {
    if (next.length === files.length && next.every((file, i) => file === files[i])) return;
    turn.current++;
    setFiles(next);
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

  // The page goes with selected words, so it is named before they are sent.
  const wordsFrom = here?.page ? `Selected text on ${here.page.title || here.page.url}` : "Selected text";

  return (
    <Form
      isLoading={!here || saving}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save to Caute" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="from" title="From" value={from} onChange={(value) => choose(value as From)}>
        {here?.page && <Form.Dropdown.Item value="page" title={here.page.title || "The page you're on"} />}
        {here?.words && <Form.Dropdown.Item value="words" title={wordsFrom} />}
        {here && here.files.length > 0 && <Form.Dropdown.Item value="files" title="Files selected in Finder" />}
        <Form.Dropdown.Item value="clipboard" title="Clipboard" />
        <Form.Dropdown.Item value="other" title="Something else" />
      </Form.Dropdown>
      <Form.TextArea
        id="content"
        title="Page or Words"
        placeholder="An address, or anything you want to keep"
        value={content}
        onChange={write}
      />
      <Form.FilePicker id="files" title="Files" value={files} onChange={pick} />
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
