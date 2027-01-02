import { Action, ActionPanel, Detail, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { changed, confirm, Empty, PreferencesAction, run, useSubmit } from "./components/common";
import { readApi } from "./connections";
import { keptMarkdown } from "./lib/format";
import { errorMessage } from "./lib/http";
import type { Kept } from "./lib/read";

export default function SearchMemory() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const { data, isLoading, error, revalidate } = usePromise(
    (words: string, place: string) => readApi().memory(words, place),
    [query.trim(), category],
  );
  const { data: categories, revalidate: reloadCategories } = usePromise(() => readApi().categories());
  const reload = () => Promise.all([revalidate(), reloadCategories()]);
  useEffect(() => {
    // Its last article is gone, and so is its entry in the dropdown: show everything again.
    if (category && categories && !categories.some(({ path }) => path === category)) setCategory("");
  }, [categories]);
  return (
    <List
      isLoading={isLoading}
      throttle
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search what you kept"
      searchBarAccessory={
        <List.Dropdown tooltip="Category" value={category} onChange={setCategory}>
          <List.Dropdown.Item value="" title="All Categories" />
          {categories?.map(({ path, n }) => (
            <List.Dropdown.Item key={path} value={path} title={`${path} (${n})`} />
          ))}
        </List.Dropdown>
      }
    >
      <Empty error={error} title="Nothing Kept" description="Keep an article to find it here." />
      {data?.map((kept) => (
        <List.Item
          key={kept.id}
          icon={Icon.Bookmark}
          title={kept.title}
          subtitle={kept.source}
          accessories={[
            ...(kept.markCount > 0
              ? [{ icon: Icon.Highlight, text: String(kept.markCount), tooltip: "Highlights" }]
              : []),
            ...(kept.category ? [{ tag: kept.category }] : []),
            { date: new Date(kept.keptAt) },
          ]}
          actions={
            <ActionPanel>
              <Action.Push
                title="Show Text and Highlights"
                icon={Icon.Book}
                target={<KeptDetail id={kept.id} />}
                onPop={reload}
              />
              <KeptActions kept={kept} reload={reload} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

export function KeptDetail({ id }: { id: number }) {
  const { pop } = useNavigation();
  const { data, isLoading, error, revalidate } = usePromise((n: number) => readApi().kept(n), [id]);
  return (
    <Detail
      isLoading={isLoading}
      markdown={data ? keptMarkdown(data) : error ? `# Could Not Load\n\n${errorMessage(error)}` : ""}
      actions={
        <ActionPanel>
          {data ? <KeptActions kept={data} reload={revalidate} onForgotten={pop} /> : <PreferencesAction />}
        </ActionPanel>
      }
    />
  );
}

function KeptActions({ kept, reload, onForgotten }: { kept: Kept; reload: () => unknown; onForgotten?: () => void }) {
  return (
    <>
      <ActionPanel.Section>
        {/^https?:/i.test(kept.url) && <Action.OpenInBrowser title="Open Original" url={kept.url} />}
        <Action.OpenInBrowser title="Open in OpenTodo Read" url={readApi().keptUrl(kept.id)} />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.Push
          title="Add Highlight"
          icon={Icon.Highlight}
          shortcut={Keyboard.Shortcut.Common.New}
          target={<HighlightForm kept={kept} reload={reload} />}
        />
        <Action.Push
          title="Edit Note and Category"
          icon={Icon.Pencil}
          shortcut={Keyboard.Shortcut.Common.Edit}
          target={<KeptForm kept={kept} reload={reload} />}
        />
        {kept.marks.length > 0 && (
          <ActionPanel.Submenu title="Remove Highlight" icon={Icon.Eraser}>
            {kept.marks.map((mark) => (
              <Action
                key={mark.id}
                title={mark.quote.slice(0, 60)}
                style={Action.Style.Destructive}
                onAction={async () => {
                  if (!(await confirm("Remove this highlight?", mark.quote.slice(0, 200), "Remove"))) return;
                  if ((await run("Removing", () => readApi().removeMark(mark.id), "Highlight removed")).ok) reload();
                }}
              />
            ))}
          </ActionPanel.Submenu>
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.CopyToClipboard title="Copy URL" content={kept.url} shortcut={Keyboard.Shortcut.Common.Copy} />
        <Action.CopyToClipboard title="Copy as Markdown" content={keptMarkdown(kept)} />
        <Action
          title="Forget"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          shortcut={Keyboard.Shortcut.Common.Remove}
          onAction={async () => {
            const message = "Its text, highlights, and note are deleted. This cannot be undone.";
            if (!(await confirm(`Forget "${kept.title}"?`, message, "Forget"))) return;
            if ((await run("Forgetting", () => readApi().forget(kept.id), "Forgotten")).ok) (onForgotten ?? reload)();
          }}
        />
      </ActionPanel.Section>
    </>
  );
}

function HighlightForm({ kept, reload }: { kept: Kept; reload: () => unknown }) {
  const { pop } = useNavigation();
  const [busy, submit] = useSubmit();
  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Add Highlight"
            onSubmit={({ quote, note }: { quote: string; note: string }) =>
              submit(async () => {
                const save = () => readApi().highlight(kept.id, quote.trim(), note.trim() || undefined);
                if (!(await run("Saving", save, "Highlight added")).ok) return;
                reload();
                pop();
              })
            }
          />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="quote"
        title="Quote"
        placeholder="Words from the text"
        info="The words exactly as they are in the text."
      />
      <Form.TextArea id="note" title="Note" placeholder="Optional" />
    </Form>
  );
}

function KeptForm({ kept, reload }: { kept: Kept; reload: () => unknown }) {
  const { pop } = useNavigation();
  const [busy, submit] = useSubmit();
  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save"
            onSubmit={(values: { note: string; category: string }) =>
              submit(async () => {
                const save = () => readApi().changeKept(kept.id, changed(values, kept));
                if (!(await run("Saving", save, "Saved")).ok) return;
                reload();
                pop();
              })
            }
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="category"
        title="Category"
        placeholder="Work/Research"
        defaultValue={kept.category}
        info="Up to 4 levels, separated by /"
      />
      <Form.TextArea id="note" title="Note" placeholder="Optional" defaultValue={kept.note} />
    </Form>
  );
}
