import { useRef, useState } from "react";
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
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { t } from "./i18n";
import { addItem, Category, deleteItem, getCategories, getItems, getLists, Item, ItemPatch, updateItem } from "./api";

type Step = { undo: () => Promise<unknown>; redo: () => Promise<unknown> };
type Entry = Step & { title: string };
type Record_ = (title: string, step: Step) => void;

const fields = (i: Item) => ({
  Name: i.Name,
  Amount: i.Amount ?? "",
  Unit: i.Unit,
  CategoryId: i.CategoryId,
  Description: i.Description,
});

// Re-creates deleted items (they get new ids), re-checking bought ones. Returns the new ids.
const restore = async (listId: string, deleted: Item[]) =>
  (
    await Promise.all(
      deleted.map(async (i) => {
        const created = await addItem(listId, fields(i));
        if (i.Checked && created?.Id) await updateItem(listId, created.Id, { Checked: 1 });
        return created?.Id;
      }),
    )
  ).filter((id): id is string => !!id);

const patchStep = (listId: string, id: string, prev: ItemPatch, next: ItemPatch): Step => ({
  undo: () => updateItem(listId, id, prev),
  redo: () => updateItem(listId, id, next),
});
// Items that exist after the action (`present`: added) or not (deleted). Ids change on every re-create.
function presenceStep(listId: string, snapshot: Item[], present: boolean): Step {
  let ids = present ? snapshot.map((i) => i.Id) : [];
  const del = async () => {
    await Promise.all(ids.map((id) => deleteItem(listId, id)));
    ids = [];
  };
  const add = async () => {
    ids = await restore(listId, snapshot);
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

export default function Command() {
  const { data: lists, isLoading, revalidate } = usePromise(getLists);
  return (
    <List isLoading={isLoading} searchBarPlaceholder={t.searchLists}>
      {lists?.map((l) => (
        <List.Item
          key={l.Id}
          title={l.Name}
          icon={letterIcon(l.Name)}
          accessories={[{ text: `${l.ItemsCount - l.CheckedItemsCount} / ${l.ItemsCount}` }]}
          actions={
            <ActionPanel>
              <Action.Push
                title={t.openList}
                icon={Icon.ArrowRight}
                target={<Items listId={l.Id} name={l.Name} />}
                onPop={revalidate}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function Items({ listId, name }: { listId: string; name: string }) {
  const { data: items, isLoading, mutate, revalidate } = usePromise(getItems, [listId]);
  const { data: categories = [] } = usePromise(getCategories);
  const [search, setSearch] = useState("");

  // Undo/redo stacks for this list view, newest last. Toast "Undo" undoes that entry;
  // ⌘Z / ⌘Y in the panel undo the newest change / redo the last undone one. A new change clears redo.
  const [history, setHistory] = useState<Entry[]>([]);
  const [future, setFuture] = useState<Entry[]>([]);
  const undo = async (entry: Entry) => {
    setHistory((h) => h.filter((e) => e !== entry));
    try {
      await entry.undo();
      setFuture((f) => [...f, entry]);
      showToast({ title: `${t.undone}: ${entry.title}` });
    } catch (e) {
      showFailureToast(e, { title: t.undoFailed });
    }
    revalidate();
  };
  const redo = async (entry: Entry) => {
    setFuture((f) => f.filter((e) => e !== entry));
    try {
      await entry.redo();
      setHistory((h) => [...h, entry]);
      showToast({ title: `${t.redone}: ${entry.title}` });
    } catch (e) {
      showFailureToast(e, { title: t.redoFailed });
    }
    revalidate();
  };
  const record: Record_ = (title, step) => {
    const entry = { title, ...step };
    setHistory((h) => [...h.slice(-49), entry]);
    setFuture([]);
    showToast({
      title,
      primaryAction: {
        title: t.undo,
        shortcut: { macOS: { modifiers: ["cmd"], key: "z" }, Windows: { modifiers: ["ctrl"], key: "z" } },
        onAction: (t) => (t.hide(), undo(entry)),
      },
    });
  };
  const last = history.at(-1);
  const next = future.at(-1);
  const undoAction = (
    <>
      {last && (
        <Action
          title={`${t.undo}: ${last.title}`}
          icon={Icon.ArrowCounterClockwise}
          shortcut={{ macOS: { modifiers: ["cmd"], key: "z" }, Windows: { modifiers: ["ctrl"], key: "z" } }}
          onAction={() => undo(last)}
        />
      )}
      {next && (
        <Action
          title={`${t.redo}: ${next.title}`}
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.ToggleQuickLook}
          onAction={() => redo(next)}
        />
      )}
    </>
  );
  const catName = (id: number) => categories.find((c) => Number(c.Id) === id);

  const patch = async (item: Item, p: ItemPatch) => {
    try {
      await mutate(updateItem(listId, item.Id, p), {
        optimisticUpdate: (data) =>
          (data ?? []).map((i) => (i.Id === item.Id ? { ...i, ...p, CheckedChangeDate: new Date().toISOString() } : i)),
      });
      return true;
    } catch (e) {
      showFailureToast(e, { title: t.saveFailed });
      return false;
    }
  };
  const remove = async (item: Item) => {
    try {
      await mutate(deleteItem(listId, item.Id), {
        optimisticUpdate: (data) => (data ?? []).filter((i) => i.Id !== item.Id),
      });
      record(`${t.deleted}: ${item.Name}`, presenceStep(listId, [item], false));
    } catch (e) {
      showFailureToast(e, { title: t.deleteFailed });
    }
  };
  const setCategory = async (item: Item, c: Category) => {
    const prev = item.CategoryId;
    if (await patch(item, { CategoryId: Number(c.Id) }))
      record(
        `${t.category}: ${c.Name}`,
        patchStep(listId, item.Id, { CategoryId: prev }, { CategoryId: Number(c.Id) }),
      );
  };

  const open = items?.filter((i) => !i.Checked) ?? [];
  const done = (items?.filter((i) => i.Checked) ?? []).sort((a, b) =>
    (b.CheckedChangeDate ?? "").localeCompare(a.CheckedChangeDate ?? ""),
  );
  const removeBought = async () => {
    if (!done.length) return showToast({ title: t.noBought });
    const ok = await confirmAlert({
      title: t.deleteBoughtQ(done.length),
      primaryAction: { title: t.delete, style: Alert.ActionStyle.Destructive },
    });
    if (!ok) return;
    const bought = done;
    try {
      // ponytail: one DELETE per item; bulk DELETE /multipleitems exists but its body format is unverified
      await mutate(Promise.all(bought.map((i) => deleteItem(listId, i.Id))), {
        optimisticUpdate: (data) => (data ?? []).filter((i) => !i.Checked),
      });
      record(t.deletedBought(bought.length), presenceStep(listId, bought, false));
    } catch (e) {
      showFailureToast(e, { title: t.deleteFailed });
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
    const current = amountOf(item);
    const n = parseFloat(current.replace(",", ".")) || 1;
    const next = Math.max(1, n + delta);
    if (next === n) return;
    const Amount = String(next).replace(".", ",");
    burstStart.current[item.Id] ??= current;
    setAmounts((a) => ({ ...a, [item.Id]: Amount }));
    clearTimeout(timers.current[item.Id]);
    timers.current[item.Id] = setTimeout(async () => {
      const prev = burstStart.current[item.Id];
      delete burstStart.current[item.Id];
      if (await patch(item, { Amount }))
        record(`${t.amount}: ${Amount}`, patchStep(listId, item.Id, { Amount: prev }, { Amount }));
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
        `${Checked ? t.bought : t.toBuy}: ${item.Name}`,
        patchStep(listId, item.Id, { Checked: item.Checked }, { Checked }),
      );
  };

  const query = search.trim();
  const quickAdd = async () => {
    try {
      const created = await mutate(addItem(listId, { Name: query }));
      setSearch("");
      if (created?.Id) record(`${t.added}: ${query}`, presenceStep(listId, [created], true));
      else showToast({ title: `${t.added}: ${query}` });
    } catch (e) {
      showFailureToast(e, { title: t.addFailed });
    }
  };
  const addActions = (
    <>
      {query && <Action title={t.add(query)} icon={Icon.PlusCircle} onAction={quickAdd} />}
      <Action.Push
        title={query ? t.addDetails(query) : t.addItem}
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
              title={item.Checked ? t.markToBuy : t.markBought}
              icon={Icon.Checkmark}
              onAction={() => toggle(item)}
            />
            <Action
              title={t.increase}
              icon={Icon.PlusCircle}
              shortcut={{ macOS: { modifiers: ["cmd"], key: "=" }, Windows: { modifiers: ["ctrl"], key: "=" } }}
              onAction={() => step(item, 1)}
            />
            <Action
              title={t.decrease}
              icon={Icon.MinusCircle}
              shortcut={{ macOS: { modifiers: ["cmd"], key: "-" }, Windows: { modifiers: ["ctrl"], key: "-" } }}
              onAction={() => step(item, -1)}
            />
            <Action.Push
              title={t.editItem}
              icon={Icon.Pencil}
              shortcut={Keyboard.Shortcut.Common.Edit}
              target={
                <ItemForm listId={listId} categories={categories} item={item} onDone={revalidate} record={record} />
              }
            />
            <ActionPanel.Submenu
              title={t.changeCategory}
              icon={Icon.Tag}
              shortcut={{ macOS: { modifiers: ["cmd"], key: "t" }, Windows: { modifiers: ["ctrl"], key: "t" } }}
            >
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
                title={t.deleteItem}
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() => remove(item)}
              />
              <Action
                title={t.deleteBought}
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
      searchBarPlaceholder={t.searchOrAdd}
    >
      <List.EmptyView
        icon={Icon.Plus}
        title={query ? t.enterAdd(query) : t.typeToAdd}
        description={query ? t.addDetailsHint : undefined}
        actions={
          <ActionPanel>
            {addActions}
            {undoAction}
          </ActionPanel>
        }
      />
      <List.Section title={t.toBuy}>{open.map(row)}</List.Section>
      <List.Section title={t.bought}>{done.map(row)}</List.Section>
    </List>
  );
}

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

  const submit = async (v: { Name: string; Amount: string; Unit: string; CategoryId: string; Description: string }) => {
    if (!v.Name.trim()) {
      showToast({ style: Toast.Style.Failure, title: t.nameRequired });
      return false;
    }
    const body = { ...v, Name: v.Name.trim(), CategoryId: Number(v.CategoryId) };
    try {
      if (item) {
        await updateItem(listId, item.Id, body);
        record(`${t.saved}: ${body.Name}`, patchStep(listId, item.Id, fields(item), body));
      } else {
        const created = await addItem(listId, body);
        if (created?.Id) record(`${t.added}: ${body.Name}`, presenceStep(listId, [created], true));
      }
      onDone();
      pop();
    } catch (e) {
      showFailureToast(e, { title: item ? t.saveFailed : t.addFailed });
    }
  };

  return (
    <Form
      navigationTitle={item ? t.editItem : t.addItem}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={item ? t.save : t.addShort} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField id="Name" title={t.name} defaultValue={item?.Name ?? props.name} autoFocus />
      <Form.TextField id="Amount" title={t.amount} defaultValue={item?.Amount ?? undefined} />
      <Form.TextField id="Unit" title={t.unit} defaultValue={item?.Unit} placeholder={t.unitPlaceholder} />
      <Form.Dropdown id="CategoryId" title={t.category} defaultValue={item ? String(item.CategoryId) : undefined}>
        {props.categories.map((c) => (
          <Form.Dropdown.Item key={c.Id} value={c.Id} title={c.Name} icon={c.IconUrl} />
        ))}
      </Form.Dropdown>
      <Form.TextArea id="Description" title={t.note} defaultValue={item?.Description} />
    </Form>
  );
}
