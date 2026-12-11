import { Action, ActionPanel, Alert, confirmAlert, Form, Icon, showHUD, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { readRenameMetadata } from "../lib/media/rename-metadata";
import { lstat, readdir } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { useMemo, useState } from "react";
import { plural, recordOperation } from "../lib/actions/flows";
import { showFailure } from "../lib/feedback";
import { fingerprint } from "../lib/filesystem/stat";
import type { OperationItem } from "../lib/operations/types";
import type { Preferences } from "../lib/prefs";
import {
  type CaseMode,
  DEFAULT_RULES,
  type ExtensionMode,
  planRenames,
  usesMetadata,
  type RenameItem,
  type RenameRules,
  summarizePlan,
} from "../lib/rename/plan";
import { relocateAll } from "../lib/rename/relocate";

type SortBy = "name" | "modified" | "created" | "size" | "selection";

interface Loaded {
  items: (RenameItem & { mtimeMs: number; birthtimeMs: number; size: number })[];
  listing: Map<string, string[]>;
}

async function load(paths: string[]): Promise<Loaded> {
  const items = await Promise.all(
    paths.map(async (path) => {
      const info = await lstat(path);
      return {
        path,
        isDirectory: info.isDirectory(),
        mtimeMs: info.mtimeMs,
        birthtimeMs: info.birthtimeMs,
        size: info.size,
      };
    }),
  );
  const listing = new Map<string, string[]>();
  for (const dir of new Set(paths.map((p) => dirname(p)))) {
    listing.set(dir, await readdir(dir));
  }
  return { items, listing };
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

function sortItems(items: Loaded["items"], by: SortBy) {
  const copy = [...items];
  switch (by) {
    case "name":
      return copy.sort((a, b) => collator.compare(basename(a.path), basename(b.path)));
    case "modified":
      return copy.sort((a, b) => a.mtimeMs - b.mtimeMs);
    case "created":
      return copy.sort((a, b) => a.birthtimeMs - b.birthtimeMs);
    case "size":
      return copy.sort((a, b) => a.size - b.size);
    default:
      return copy;
  }
}

function toInt(value: string, fallback: number, min: number, max: number): number {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

const PREVIEW_LINES = 12;

function RenameForm({ paths, prefs }: { paths: string[]; prefs: Preferences }) {
  const { data, isLoading } = usePromise(load, [paths]);
  const [values, setValues] = useState({
    find: "",
    replace: "",
    useRegex: false,
    caseSensitive: false,
    template: "{name}",
    start: "1",
    step: "1",
    pad: "1",
    caseMode: "keep" as CaseMode,
    prefix: "",
    suffix: "",
    extensionMode: "keep" as ExtensionMode,
    newExtension: "",
    sortBy: "name" as SortBy,
  });
  const set =
    <K extends keyof typeof values>(key: K) =>
    (value: (typeof values)[K]) =>
      setValues((v) => ({ ...v, [key]: value }));

  const rules: RenameRules = {
    ...DEFAULT_RULES,
    ...values,
    start: toInt(values.start, 1, -1_000_000, 1_000_000),
    step: toInt(values.step, 1, -1000, 1000),
    pad: toInt(values.pad, 1, 1, 10),
  };
  const ordered = useMemo(() => (data ? sortItems(data.items, values.sortBy) : []), [data, values.sortBy]);
  const needsMeta = usesMetadata(rules.template);
  const meta = usePromise(readRenameMetadata, [paths], { execute: needsMeta, onError: () => undefined });
  const plan = data ? planRenames(ordered, rules, { listing: data.listing, metadata: meta.data }) : [];
  const summary = summarizePlan(plan);

  const preview =
    plan.length === 0
      ? "Loading…"
      : [
          ...plan.slice(0, PREVIEW_LINES).map((p) => {
            const mark = p.status === "error" ? "⚠︎" : p.status === "unchanged" ? "·" : "→";
            return `${p.oldName}  ${mark}  ${p.status === "error" ? p.reason : p.newName}`;
          }),
          ...(plan.length > PREVIEW_LINES ? [`…and ${plan.length - PREVIEW_LINES} more`] : []),
        ].join("\n");

  async function submit() {
    const ready = plan.filter((p) => p.status === "ok");
    if (ready.length === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: summary.errors > 0 ? "Fix the problems first" : "Nothing would change",
      });
      return;
    }
    if (summary.errors > 0) {
      const go = await confirmAlert({
        title: `Rename ${plural(ready.length, "item")}?`,
        message: `${plural(summary.errors, "item")} with problems will be left alone.`,
        primaryAction: { title: "Rename", style: Alert.ActionStyle.Default },
      });
      if (!go) {
        return;
      }
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: `Renaming ${plural(ready.length, "item")}…` });
    try {
      const result = await relocateAll(ready.map((p) => ({ from: p.from, to: p.to })));
      const records: OperationItem[] = [];
      for (const r of result.done) {
        const print = await fingerprint(r.to, { tree: true });
        if (print) {
          records.push({ path: r.to, originalPath: r.from, fingerprint: print });
        }
      }
      await recordOperation(prefs, "rename", `Renamed ${plural(records.length, "item")}`, records);
      await toast.hide();
      if (result.failed.length > 0) {
        await showToast({
          style: Toast.Style.Failure,
          title: `Renamed ${result.done.length} of ${ready.length}`,
          message: result.failed[0].reason,
        });
        return;
      }
      await showHUD(`Renamed ${plural(result.done.length, "item")}. Undo with “Undo Last FileKit Operation”`);
    } catch (error) {
      await toast.hide();
      await showFailure(error);
    }
  }

  return (
    <Form
      isLoading={isLoading || (needsMeta && meta.isLoading)}
      navigationTitle={`Rename ${plural(paths.length, "item")}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={`Rename ${plural(summary.ok, "Item")}`} icon={Icon.Pencil} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description
        title="Preview"
        text={`${preview}\n\n${summary.ok} will change · ${summary.unchanged} unchanged · ${summary.errors} with problems`}
      />
      <Form.Separator />
      <Form.TextField id="find" title="Find" value={values.find} onChange={set("find")} placeholder="Text to replace" />
      <Form.TextField
        placeholder="Replace with"
        id="replace"
        title="Replace With"
        value={values.replace}
        onChange={set("replace")}
        info="With regex, use $1, $2 for groups."
      />
      <Form.Checkbox id="useRegex" label="Regular expression" value={values.useRegex} onChange={set("useRegex")} />
      <Form.Checkbox
        id="caseSensitive"
        label="Match case"
        value={values.caseSensitive}
        onChange={set("caseSensitive")}
      />
      <Form.Separator />
      <Form.TextField
        placeholder="{name} {n}"
        id="template"
        title="Name Template"
        value={values.template}
        onChange={set("template")}
        info="{name} the current name · {n} counter · {date} today · {parent} folder name · {ext} extension. From the file itself: {taken} date taken · {width} {height} · {camera} · {artist} {album} {title} · {duration}"
      />
      <Form.TextField placeholder="1" id="start" title="Counter Start" value={values.start} onChange={set("start")} />
      <Form.TextField placeholder="1" id="step" title="Counter Step" value={values.step} onChange={set("step")} />
      <Form.TextField
        placeholder="2"
        id="pad"
        title="Counter Digits"
        value={values.pad}
        onChange={set("pad")}
        info="3 gives 001, 002…"
      />
      <Form.Dropdown
        id="sortBy"
        title="Number In Order Of"
        value={values.sortBy}
        onChange={(v) => set("sortBy")(v as SortBy)}
      >
        <Form.Dropdown.Item value="name" title="Name" />
        <Form.Dropdown.Item value="modified" title="Date Modified" />
        <Form.Dropdown.Item value="created" title="Date Created" />
        <Form.Dropdown.Item value="size" title="Size" />
        <Form.Dropdown.Item value="selection" title="Finder Selection" />
      </Form.Dropdown>
      <Form.Separator />
      <Form.Dropdown
        id="caseMode"
        title="Case"
        value={values.caseMode}
        onChange={(v) => set("caseMode")(v as CaseMode)}
      >
        <Form.Dropdown.Item value="keep" title="Keep" />
        <Form.Dropdown.Item value="lower" title="lowercase" />
        <Form.Dropdown.Item value="upper" title="UPPERCASE" />
        <Form.Dropdown.Item value="title" title="Title Case" />
        <Form.Dropdown.Item value="sentence" title="Sentence case" />
        <Form.Dropdown.Item value="kebab" title="kebab-case" />
        <Form.Dropdown.Item value="snake" title="snake_case" />
        <Form.Dropdown.Item value="camel" title="camelCase" />
      </Form.Dropdown>
      <Form.TextField
        placeholder="Prefix (optional)"
        id="prefix"
        title="Prefix"
        value={values.prefix}
        onChange={set("prefix")}
      />
      <Form.TextField
        placeholder="Suffix (optional)"
        id="suffix"
        title="Suffix"
        value={values.suffix}
        onChange={set("suffix")}
      />
      <Form.Dropdown
        id="extensionMode"
        title="Extension"
        value={values.extensionMode}
        onChange={(v) => set("extensionMode")(v as ExtensionMode)}
      >
        <Form.Dropdown.Item value="keep" title="Keep" />
        <Form.Dropdown.Item value="lower" title="Lowercase" />
        <Form.Dropdown.Item value="change" title="Change To…" />
        <Form.Dropdown.Item value="remove" title="Remove" />
      </Form.Dropdown>
      {values.extensionMode === "change" && (
        <Form.TextField
          id="newExtension"
          title="New Extension"
          value={values.newExtension}
          onChange={set("newExtension")}
          placeholder="jpg"
        />
      )}
    </Form>
  );
}

export function BatchRenameForm({ paths, prefs }: { paths: string[]; prefs: Preferences }) {
  return <RenameForm paths={paths} prefs={prefs} />;
}
