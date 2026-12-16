import { useEffect, useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from "@raycast/api";
import { FormValidation, showFailureToast, useCachedPromise, useForm, usePromise } from "@raycast/utils";
import {
  addItem,
  Category,
  deleteItem,
  getCategories,
  getCategoryHints,
  getItems,
  getLists,
  Item,
  ItemPatch,
  updateItem,
} from "./api";

type Step = { undo: () => Promise<unknown>; redo: () => Promise<unknown> };
type Entry = Step & { title: string };
type Record_ = (title: string, step: Step) => void;

const shortcut = (key: Keyboard.KeyEquivalent): Keyboard.Shortcut => ({
  macOS: { modifiers: ["cmd"], key },
  Windows: { modifiers: ["ctrl"], key },
});

// All writes run one at a time, in the order they were started, so a later change always lands last.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn);
  queue = run.catch(() => undefined);
  return run;
}

// Undo re-creates deleted items, which get new ids. `alias` maps an old id to its replacement,
// so older history entries still reach the restored item.
const alias = new Map<string, string>();
const current = (id: string) => {
  while (alias.has(id)) id = alias.get(id)!;
  return id;
};

const fields = (i: Item) => ({
  Name: i.Name,
  Amount: i.Amount ?? "",
  Unit: i.Unit,
  CategoryId: i.CategoryId,
  Description: i.Description,
});

// Runs `fn` for every item, waits for all, and returns the items it succeeded for plus the first error.
async function each(items: Item[], fn: (i: Item) => Promise<unknown>) {
  const results = await Promise.allSettled(items.map(fn));
  const ok = items.filter((_, n) => results[n].status === "fulfilled");
  const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
  return { ok, error: failed?.reason as unknown };
}
const failIf = (error: unknown) => {
  if (error) throw error;
};

const patchStep = (listId: string, id: string, prev: ItemPatch, next: ItemPatch): Step => ({
  undo: () => updateItem(listId, current(id), prev),
  redo: () => updateItem(listId, current(id), next),
});
// Items that exist after the action (`present`: added) or not (deleted).
function presenceStep(listId: string, snapshot: Item[], present: boolean): Step {
  const del = async () => failIf((await each(snapshot, (i) => deleteItem(listId, current(i.Id)))).error);
  const add = async () => {
    const { error } = await each(snapshot, async (i) => {
      const created = await addItem(listId, fields(i));
      if (!created?.Id) throw new Error(`Could not restore ${i.Name}`);
      alias.set(current(i.Id), created.Id);
      if (i.Checked) await updateItem(listId, created.Id, { Checked: 1 });
    });
    failIf(error);
  };
  return present ? { undo: del, redo: add } : { undo: add, redo: del };
}

// Letter avatar. getAvatarIcon from @raycast/utils emits an unencoded data URI ("#" in colors breaks it).
const COLORS = ["#E5484D", "#F76B15", "#FFC53D", "#46A758", "#12A594", "#0090FF", "#8E4EC6", "#D6409F"];
function letterIcon(name: string) {
  const letter = (name.trim()[0] ?? "?").toUpperCase();
  const color = COLORS[[...name].reduce((h, c) => h + c.charCodeAt(0), 0) % COLORS.length];
  const esc = letter.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" rx="14" fill="${color}"/><text x="32" y="44" font-family="-apple-system,Helvetica" font-size="34" font-weight="600" fill="#fff" text-anchor="middle">${esc}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function ErrorView({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <List.EmptyView
      icon={{ source: Icon.Warning, tintColor: Color.Red }}
      title="Could not load data from Listonic"
      description={error.message}
      actions={
        <ActionPanel>
          <Action title="Retry" icon={Icon.ArrowClockwise} onAction={retry} />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}

export default function Command() {
  const { data: lists, isLoading, error, revalidate } = usePromise(getLists);
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search lists">
      {error && !isLoading ? (
        <ErrorView error={error} retry={revalidate} />
      ) : (
        lists?.map((l) => (
          <List.Item
            key={l.Id}
            title={l.Name}
            icon={letterIcon(l.Name)}
            accessories={[{ text: `${l.ItemsCount - l.CheckedItemsCount} / ${l.ItemsCount}` }]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Open List"
                  icon={Icon.ArrowRight}
                  target={<Items listId={l.Id} name={l.Name} />}
                  onPop={revalidate}
                />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}

function Items({ listId, name }: { listId: string; name: string }) {
  const { data: items, isLoading, error, mutate, revalidate } = usePromise(getItems, [listId]);
  const { data: categories = [] } = usePromise(getCategories);
  const [search, setSearch] = useState("");

  // Undo/redo stacks for this list view, newest last. Toast "Undo" undoes that entry;
  // ⌘Z / ⌘Y in the panel undo the newest change / redo the last undone one. A new change clears redo.
  // An entry leaves its stack at once (so repeated presses walk back in order) and returns if the request fails.
  const [history, setHistory] = useState<Entry[]>([]);
  const [future, setFuture] = useState<Entry[]>([]);
  const undo = async (entry: Entry) => {
    setHistory((h) => h.filter((e) => e !== entry));
    try {
      await serial(entry.undo);
      setFuture((f) => [...f, entry]);
      showToast({ title: `Undone: ${entry.title}` });
    } catch (e) {
      setHistory((h) => [...h, entry]);
      showFailureToast(e, { title: "Could not undo" });
    }
    revalidate();
  };
  const redo = async (entry: Entry) => {
    setFuture((f) => f.filter((e) => e !== entry));
    try {
      await serial(entry.redo);
      setHistory((h) => [...h, entry]);
      showToast({ title: `Redone: ${entry.title}` });
    } catch (e) {
      setFuture((f) => [...f, entry]);
      showFailureToast(e, { title: "Could not redo" });
    }
    revalidate();
  };
  const record: Record_ = (title, step) => {
    const entry = { title, ...step };
    setHistory((h) => [...h.slice(-49), entry]);
    setFuture([]);
    showToast({
      title,
      primaryAction: { title: "Undo", shortcut: shortcut("z"), onAction: (t) => (t.hide(), undo(entry)) },
    });
  };
  const last = history.at(-1);
  const next = future.at(-1);
  const undoAction = (
    <>
      {last && (
        <Action
          title={`Undo: ${last.title}`}
          icon={Icon.ArrowCounterClockwise}
          shortcut={shortcut("z")}
          onAction={() => undo(last)}
        />
      )}
      {next && (
        <Action
          title={`Redo: ${next.title}`}
          icon={Icon.ArrowClockwise}
          shortcut={shortcut("y")}
          onAction={() => redo(next)}
        />
      )}
    </>
  );
  const catName = (id: number) => categories.find((c) => Number(c.Id) === id);

  const patch = async (item: Item, p: ItemPatch) => {
    try {
      await mutate(
        serial(() => updateItem(listId, item.Id, p)),
        {
          optimisticUpdate: (data) =>
            (data ?? []).map((i) =>
              i.Id === item.Id ? { ...i, ...p, CheckedChangeDate: new Date().toISOString() } : i,
            ),
        },
      );
      return true;
    } catch (e) {
      showFailureToast(e, { title: "Could not save" });
      return false;
    }
  };
  const remove = async (item: Item) => {
    try {
      await mutate(
        serial(() => deleteItem(listId, item.Id)),
        { optimisticUpdate: (data) => (data ?? []).filter((i) => i.Id !== item.Id) },
      );
      record(`Deleted: ${item.Name}`, presenceStep(listId, [item], false));
    } catch (e) {
      showFailureToast(e, { title: "Could not delete" });
    }
  };
  const setCategory = async (item: Item, c: Category) => {
    const prev = item.CategoryId;
    if (await patch(item, { CategoryId: Number(c.Id) }))
      record(`Category: ${c.Name}`, patchStep(listId, item.Id, { CategoryId: prev }, { CategoryId: Number(c.Id) }));
  };

  const open = items?.filter((i) => !i.Checked) ?? [];
  const done = (items?.filter((i) => i.Checked) ?? []).sort((a, b) =>
    (b.CheckedChangeDate ?? "").localeCompare(a.CheckedChangeDate ?? ""),
  );
  const removeBought = async () => {
    if (!done.length) return showToast({ title: "No bought items" });
    const ok = await confirmAlert({
      title: `Delete ${done.length} bought item${done.length === 1 ? "" : "s"}?`,
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!ok) return;
    // ponytail: one DELETE per item; bulk DELETE /multipleitems exists but its body format is unverified
    const result = await mutate(
      serial(() => each(done, (i) => deleteItem(listId, i.Id))),
      { optimisticUpdate: (data) => (data ?? []).filter((i) => !i.Checked) },
    );
    // Undo covers every item that was deleted, even if some deletions failed.
    if (result.ok.length) record(`Deleted bought items (${result.ok.length})`, presenceStep(listId, result.ok, false));
    if (result.error) {
      showFailureToast(result.error, { title: "Could not delete some items" });
      revalidate();
    }
  };

  // Amount is free text ("2", "1,5", "" or null); empty counts as 1, minimum 1.
  // Rapid presses update a local override instantly; one PATCH goes out 350 ms after the last press.
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const timers = useRef<Record<string, NodeJS.Timeout>>({});
  const burstStart = useRef<Record<string, string>>({}); // amount before the current burst, for undo
  const amountOf = (item: Item) => amounts[item.Id] ?? item.Amount ?? "";
  const step = (item: Item, delta: number) => {
    const before = amountOf(item);
    const n = parseFloat(before.replace(",", ".")) || 1;
    const value = Math.max(1, n + delta);
    if (value === n) return;
    const Amount = String(value).replace(".", ",");
    burstStart.current[item.Id] ??= before;
    setAmounts((a) => ({ ...a, [item.Id]: Amount }));
    clearTimeout(timers.current[item.Id]);
    timers.current[item.Id] = setTimeout(async () => {
      const prev = burstStart.current[item.Id];
      delete burstStart.current[item.Id];
      if (await patch(item, { Amount }))
        record(`Amount: ${Amount}`, patchStep(listId, item.Id, { Amount: prev }, { Amount }));
      // Drop the override only if no newer press changed it while the request was in flight.
      setAmounts((a) => {
        if (a[item.Id] !== Amount) return a;
        const rest = { ...a };
        delete rest[item.Id];
        return rest;
      });
    }, 350);
  };
  const toggle = async (item: Item) => {
    const Checked = item.Checked ? 0 : 1;
    if (await patch(item, { Checked }))
      record(
        `${Checked ? "Bought" : "To buy"}: ${item.Name}`,
        patchStep(listId, item.Id, { Checked: item.Checked }, { Checked }),
      );
  };

  const query = search.trim();
  const quickAdd = async () => {
    try {
      const created = await mutate(serial(() => addItem(listId, { Name: query })));
      setSearch("");
      if (created?.Id) record(`Added: ${query}`, presenceStep(listId, [created], true));
      else showToast({ title: `Added: ${query}` });
    } catch (e) {
      showFailureToast(e, { title: "Could not add" });
    }
  };
  const addActions = (
    <>
      {query && <Action title={`Add "${query}"`} icon={Icon.PlusCircle} onAction={quickAdd} />}
      <Action.Push
        title={query ? `Add "${query}" with Details` : "Add Item"}
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.New}
        target={
          <ItemForm
            listId={listId}
            categories={categories}
            name={query}
            record={record}
            onDone={() => {
              setSearch("");
              revalidate();
            }}
          />
        }
      />
    </>
  );

  const row = (item: Item) => {
    const cat = catName(item.CategoryId);
    return (
      <List.Item
        key={item.Id}
        // ponytail: Raycast cannot color titles, so bought items render the name as a (grey) subtitle
        title={item.Checked ? "" : item.Name}
        subtitle={[item.Checked ? item.Name : "", amountOf(item), item.Unit].filter(Boolean).join(" ")}
        keywords={[item.Name]}
        icon={item.Checked ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Circle}
        accessories={cat ? [{ tag: cat.Name, icon: cat.IconUrl }] : []}
        actions={
          <ActionPanel>
            <Action
              title={item.Checked ? "Mark as to Buy" : "Mark as Bought"}
              icon={Icon.Checkmark}
              onAction={() => toggle(item)}
            />
            <Action.Push
              title="Edit Item"
              icon={Icon.Pencil}
              shortcut={Keyboard.Shortcut.Common.Edit}
              target={
                <ItemForm listId={listId} categories={categories} item={item} onDone={revalidate} record={record} />
              }
            />
            <Action
              title="Increase Amount"
              icon={Icon.PlusCircle}
              shortcut={shortcut("=")}
              onAction={() => step(item, 1)}
            />
            <Action
              title="Decrease Amount"
              icon={Icon.MinusCircle}
              shortcut={shortcut("-")}
              onAction={() => step(item, -1)}
            />
            <ActionPanel.Submenu title="Change Category" icon={Icon.Tag} shortcut={shortcut("t")}>
              {categories.map((c) => (
                <Action key={c.Id} title={c.Name} icon={c.IconUrl} onAction={() => setCategory(item, c)} />
              ))}
            </ActionPanel.Submenu>
            <ActionPanel.Section>
              {addActions}
              {undoAction}
            </ActionPanel.Section>
            <ActionPanel.Section>
              <Action
                title="Delete Item"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() => remove(item)}
              />
              <Action
                title="Delete Bought Items"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.RemoveAll}
                onAction={removeBought}
              />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List
      isLoading={isLoading}
      navigationTitle={name}
      filtering
      searchText={search}
      onSearchTextChange={setSearch}
      searchBarPlaceholder="Search or add an item"
    >
      {error && !isLoading ? (
        <ErrorView error={error} retry={revalidate} />
      ) : (
        <>
          <List.EmptyView
            icon={Icon.Plus}
            title={query ? `Press Enter to add "${query}"` : "Type a name to add an item"}
            description={query ? "⌘N: add with details" : undefined}
            actions={
              <ActionPanel>
                {addActions}
                {undoAction}
              </ActionPanel>
            }
          />
          {/* Typed name not on the list yet: offer it first, so Enter / ⌘↵ add it even when other items match. */}
          {query && !items?.some((i) => i.Name.trim().toLowerCase() === query.toLowerCase()) && (
            <List.Item
              title={`Add "${query}"`}
              icon={Icon.PlusCircle}
              keywords={[query]}
              actions={
                <ActionPanel>
                  {addActions}
                  {undoAction}
                </ActionPanel>
              }
            />
          )}
          <List.Section title="To Buy">{open.map(row)}</List.Section>
          <List.Section title="Bought">{done.map(row)}</List.Section>
        </>
      )}
    </List>
  );
}

type FormValues = { Name: string; Amount: string; Unit: string; CategoryId: string; Description: string };

function ItemForm(props: {
  listId: string;
  categories: Category[];
  item?: Item;
  name?: string;
  onDone: () => void;
  record: Record_;
}) {
  const { pop } = useNavigation();
  const { item, listId, onDone, record } = props;
  const [saving, setSaving] = useState(false);

  const { handleSubmit, itemProps, setValue } = useForm<FormValues>({
    initialValues: {
      Name: item?.Name ?? props.name ?? "",
      Amount: item?.Amount ?? "",
      Unit: item?.Unit ?? "",
      CategoryId: item ? String(item.CategoryId) : "",
      Description: item?.Description ?? "",
    },
    validation: { Name: FormValidation.Required },
    async onSubmit(v) {
      // An empty category ("Automatic") is left out, so Listonic picks one from the name.
      const body = { ...v, Name: v.Name.trim(), CategoryId: v.CategoryId ? Number(v.CategoryId) : undefined };
      setSaving(true);
      try {
        if (item) {
          await serial(() => updateItem(listId, item.Id, body));
          record(`Saved: ${body.Name}`, patchStep(listId, item.Id, fields(item), body));
        } else {
          const created = await serial(() => addItem(listId, body));
          if (created?.Id) record(`Added: ${body.Name}`, presenceStep(listId, [created], true));
        }
        onDone();
        pop();
      } catch (e) {
        showFailureToast(e, { title: item ? "Could not save" : "Could not add" });
      } finally {
        setSaving(false);
      }
    },
  });

  // New items: suggest a category from Listonic's catalog as the name is typed (exact name match),
  // until the user picks one by hand. No match keeps "Automatic": Listonic then picks on save.
  const { data: hints } = useCachedPromise(getCategoryHints, [], { execute: !item });
  const picked = useRef(false);
  const suggested = useRef("");
  const suggest = (name: string) => {
    if (item || picked.current || !hints) return;
    const id = hints[name.trim().toLowerCase()];
    suggested.current = id ? String(id) : "";
    setValue("CategoryId", suggested.current);
  };
  useEffect(() => suggest(itemProps.Name.value ?? ""), [hints]);

  return (
    <Form
      isLoading={saving}
      navigationTitle={item ? "Edit Item" : "Add Item"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={item ? "Save" : "Add"} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        title="Name"
        placeholder="Milk"
        autoFocus
        {...itemProps.Name}
        onChange={(name) => {
          itemProps.Name.onChange?.(name);
          suggest(name);
        }}
      />
      <Form.TextField title="Amount" placeholder="2" {...itemProps.Amount} />
      <Form.TextField title="Unit" placeholder="pcs, kg, l…" {...itemProps.Unit} />
      <Form.Dropdown
        title="Category"
        {...itemProps.CategoryId}
        onChange={(id) => {
          itemProps.CategoryId.onChange?.(id);
          // Picking a category by hand stops suggestions; picking Automatic turns them back on.
          picked.current = id !== "" && id !== suggested.current;
        }}
      >
        {!item && <Form.Dropdown.Item value="" title="Automatic" icon={Icon.Wand} />}
        {props.categories.map((c) => (
          <Form.Dropdown.Item key={c.Id} value={c.Id} title={c.Name} icon={c.IconUrl} />
        ))}
      </Form.Dropdown>
      <Form.TextArea title="Note" placeholder="Lactose-free" {...itemProps.Description} />
    </Form>
  );
}
