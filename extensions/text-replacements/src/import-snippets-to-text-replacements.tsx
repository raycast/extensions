import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Form,
  Icon,
  List,
  Toast,
  confirmAlert,
  popToRoot,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { readFile } from "fs/promises";
import { useMemo, useRef, useState } from "react";
import { refreshAfterSave } from "./refresh-after-save";
import { Change, loadReplacements, Replacement, saveReplacements } from "./replacements";
import { parseSnippets, Snippet } from "./snippets";

export default function ImportSnippets() {
  const { push } = useNavigation();
  const [loading, setLoading] = useState(false);

  async function openExport({ files = [] }: { files: string[] }) {
    if (loading) return;
    if (!files[0]?.toLowerCase().endsWith(".json")) {
      await showToast({ style: Toast.Style.Failure, title: "Choose a Snippets JSON File" });
      return;
    }
    setLoading(true);
    let errorTitle = "Could Not Open Snippets";
    try {
      const snippets = parseSnippets(await readFile(files[0], "utf8"));
      if (!snippets.length) throw new Error("The export contains no snippets.");
      errorTitle = "Could Not Read Text Replacements";
      const candidates = compare(snippets, loadReplacements());
      push(<SelectSnippets snippets={candidates} />);
    } catch (error) {
      showFailureToast(error, { title: errorTitle });
    } finally {
      setLoading(false);
    }
  }

  return (
    <Form
      isLoading={loading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Browse Snippets" onSubmit={openExport} />
        </ActionPanel>
      }
    >
      <Form.FilePicker id="files" title="Snippets JSON" allowMultipleSelection={false} />
      <Form.Description text="Choose the JSON file from Raycast’s Export Snippets command. You can select snippets and review changes before anything is saved to macOS." />
    </Form>
  );
}

function toggle(selection: Set<string>, keyword: string) {
  const next = new Set(selection);
  if (next.has(keyword)) next.delete(keyword);
  else next.add(keyword);
  return next;
}

function preview(text: string) {
  const line = text
    .slice(0, 100)
    .replace(/[\r\n\t]+/g, " ")
    .trim();
  return text.length > 100 ? line.replace(/[\uD800-\uDBFF]$/, "") + "…" : line;
}

type Candidate = Snippet & { previous?: Replacement };

function compare(snippets: Snippet[], current: Replacement[]): Candidate[] {
  const byShortcut = new Map<string, Replacement | null>();
  for (const row of current) byShortcut.set(row.phrase, byShortcut.has(row.phrase) ? null : row);
  return snippets.map((item) => {
    if (item.skipReason) return item;
    const previous = byShortcut.get(item.keyword);
    if (previous === null) return { ...item, skipReason: "Multiple Matches" };
    if (previous?.replacement === item.text) return { ...item, skipReason: "Unchanged" };
    return { ...item, previous };
  });
}

function SelectSnippets({ snippets }: { snippets: Candidate[] }) {
  const { push } = useNavigation();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(new Set<string>());
  const search = query.trim().toLowerCase();
  const { available, additions, conflicts, skipped } = useMemo(() => {
    const matches = search
      ? snippets.filter(({ name, keyword, text }) =>
          [name, keyword, text].some((value) => value.toLowerCase().includes(search)),
        )
      : snippets;
    const available = matches.filter((item) => !item.skipReason);
    return {
      available,
      additions: available.filter((item) => !item.previous),
      conflicts: available.filter((item) => item.previous),
      skipped: matches.filter((item) => item.skipReason),
    };
  }, [snippets, search]);

  function review() {
    if (!selected.size) {
      void showToast({ style: Toast.Style.Failure, title: "Select at Least One Snippet" });
      return;
    }
    const chosen = snippets
      .filter((item) => !item.skipReason && selected.has(item.keyword))
      .map(({ keyword, text, previous }) => ({ phrase: keyword, replacement: text, previous }));
    push(<ReviewChanges items={chosen} />);
  }

  const reviewAction = (
    <Action
      title={selected.size ? `Review Changes (${selected.size})` : "Review Changes"}
      icon={Icon.Eye}
      onAction={review}
    />
  );

  function actions(item: Snippet) {
    return (
      <ActionPanel>
        <Action
          title={selected.has(item.keyword) ? "Deselect Snippet" : "Select Snippet"}
          icon={selected.has(item.keyword) ? Icon.MinusCircle : Icon.CheckCircle}
          onAction={() => setSelected((prev) => toggle(prev, item.keyword))}
        />
        {reviewAction}
        <Action
          title={`Select All Matching Snippets (${available.length})`}
          icon={Icon.Checkmark}
          shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
          onAction={() => setSelected((prev) => new Set([...prev, ...available.map((s) => s.keyword)]))}
        />
        {selected.size > 0 && (
          <Action
            title="Clear Selection"
            icon={Icon.XMarkCircle}
            shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
            onAction={() => setSelected(new Set())}
          />
        )}
      </ActionPanel>
    );
  }

  function selectableRow(item: Candidate) {
    const checked = selected.has(item.keyword);
    const accessories: List.Item.Accessory[] = [];
    if (item.previous) {
      accessories.push({
        tag: { value: "Conflict", color: Color.Orange },
        tooltip: `macOS currently expands this shortcut to “${preview(item.previous.replacement)}”. You can compare both versions before approving an overwrite.`,
      });
    }
    accessories.push({ tag: { value: item.keyword, color: checked ? Color.Green : Color.Blue } });
    return (
      <List.Item
        key={item.keyword}
        icon={
          checked
            ? { source: Icon.CheckCircle, tintColor: Color.Green }
            : { source: Icon.Circle, tintColor: Color.SecondaryText }
        }
        title={item.name}
        subtitle={preview(item.text)}
        accessories={accessories}
        actions={actions(item)}
      />
    );
  }

  return (
    <List
      navigationTitle={`Select Snippets · ${selected.size} Selected`}
      filtering={false}
      searchText={query}
      searchBarPlaceholder="Search by name, keyword, or text…"
      onSearchTextChange={setQuery}
    >
      <List.EmptyView
        title="No Matching Snippets"
        actions={
          <ActionPanel>
            <Action title="Clear Search" icon={Icon.XMarkCircle} onAction={() => setQuery("")} />
            {selected.size > 0 && reviewAction}
          </ActionPanel>
        }
      />
      <List.Section title="New Shortcuts" subtitle={String(additions.length)}>
        {additions.map(selectableRow)}
      </List.Section>
      <List.Section title="Keyword Conflicts" subtitle={String(conflicts.length)}>
        {conflicts.map(selectableRow)}
      </List.Section>
      <List.Section title="Skipped" subtitle={String(skipped.length)}>
        {skipped.map((item, index) => {
          const unchanged = item.skipReason === "Unchanged";
          const ambiguous = item.skipReason === "Multiple Matches" || item.skipReason === "Conflict in Export";
          const color = unchanged ? Color.SecondaryText : ambiguous ? Color.Red : Color.Orange;
          return (
            <List.Item
              key={index}
              icon={{ source: unchanged ? Icon.Check : ambiguous ? Icon.Warning : Icon.MinusCircle, tintColor: color }}
              title={item.name}
              subtitle={item.keyword}
              accessories={[
                {
                  tag: { value: item.skipReason, color },
                  tooltip:
                    item.skipReason === "Multiple Matches" ? "Several macOS entries use this shortcut." : undefined,
                },
              ]}
              actions={selected.size > 0 ? <ActionPanel>{reviewAction}</ActionPanel> : undefined}
            />
          );
        })}
      </List.Section>
    </List>
  );
}

// Keep snippet content literal, even if it contains Markdown links or code fences.
function literal(text: string) {
  let length = 3;
  for (const [run] of text.matchAll(/`{3,}/g)) length = Math.max(length, run.length + 1);
  const fence = "`".repeat(length);
  return `${fence}\n${text}\n${fence}`;
}

function reviewStatus({ previous }: Change, included: boolean) {
  if (previous)
    return included
      ? { label: "Overwrite", source: Icon.Pencil, tintColor: Color.Orange, action: "Keep Existing Text" }
      : { label: "Keep Existing", source: Icon.Shield, tintColor: Color.Blue, action: "Overwrite with Snippet" };
  return included
    ? { label: "Add", source: Icon.PlusCircle, tintColor: Color.Green, action: "Skip Addition" }
    : { label: "Skip", source: Icon.MinusCircle, tintColor: Color.SecondaryText, action: "Include Addition" };
}

function ReviewChanges({ items }: { items: Change[] }) {
  const additions = items.filter((item) => !item.previous);
  const updates = items.filter((item) => item.previous);
  const [included, setIncluded] = useState(() => new Set(additions.map((item) => item.phrase)));
  const [showDetails, setShowDetails] = useState(true);
  const applying = useRef(false);
  const changes = items.filter((item) => included.has(item.phrase));
  const overwriteCount = changes.filter((item) => item.previous).length;
  const addCount = changes.length - overwriteCount;

  async function apply() {
    if (applying.current || !changes.length) return;
    applying.current = true;
    try {
      const confirmed = await confirmAlert({
        title: "Apply Changes to macOS Text Replacements?",
        message: `This will add ${addCount} and overwrite ${overwriteCount}. The totals include selected shortcuts hidden by your search.`,
        primaryAction: {
          title: "Apply Changes",
          style: overwriteCount ? Alert.ActionStyle.Destructive : Alert.ActionStyle.Default,
        },
      });
      if (!confirmed) {
        applying.current = false;
        return;
      }
      saveReplacements(changes);
    } catch (error) {
      applying.current = false;
      showFailureToast(error, { title: "Could Not Apply Changes" });
      return;
    }
    await refreshAfterSave("Text Replacements Saved", `${addCount} added, ${overwriteCount} updated`);
    await popToRoot();
  }

  function row(item: Change) {
    const { phrase, replacement, previous } = item;
    const { label, source, tintColor, action } = reviewStatus(item, included.has(phrase));
    const before = previous ? `### Current Text\n\n${literal(previous.replacement)}\n\n` : "";
    return (
      <List.Item
        key={phrase}
        title={phrase}
        icon={{ source, tintColor }}
        subtitle={label}
        detail={
          <List.Item.Detail
            markdown={`${before}### ${previous ? "Proposed Text" : "Snippet Text"}\n\n${literal(replacement)}`}
          />
        }
        actions={
          <ActionPanel>
            <Action
              title={action}
              icon={included.has(phrase) ? Icon.MinusCircle : Icon.CheckCircle}
              onAction={() => setIncluded((prev) => toggle(prev, phrase))}
            />
            <Action
              title={showDetails ? "Hide Details" : "Show Details"}
              icon={showDetails ? Icon.EyeDisabled : Icon.Eye}
              onAction={() => setShowDetails((visible) => !visible)}
            />
            {changes.length > 0 && (
              <ActionPanel.Section>
                <Action
                  title={`Apply Changes (${changes.length})`}
                  icon={overwriteCount ? Icon.Warning : Icon.CheckCircle}
                  style={overwriteCount ? Action.Style.Destructive : Action.Style.Regular}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "return" }}
                  onAction={apply}
                />
              </ActionPanel.Section>
            )}
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List
      isShowingDetail={showDetails}
      navigationTitle={`Review Changes · ${addCount} New · ${overwriteCount} Updates`}
      searchBarPlaceholder="Search selected shortcuts…  ⇧⌘Return to apply changes"
    >
      <List.Section title="New Shortcuts" subtitle={String(additions.length)}>
        {additions.map(row)}
      </List.Section>
      <List.Section title="Existing Shortcuts" subtitle={String(updates.length)}>
        {updates.map(row)}
      </List.Section>
    </List>
  );
}
