import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Form,
  Icon,
  Keyboard,
  List,
  LocalStorage,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { usePromise, showFailureToast } from "@raycast/utils";
import { createHash, randomUUID } from "node:crypto";
import { join } from "node:path";
import { useMemo, useRef, useState } from "react";
import {
  CONTEXTS_DIR,
  listNames,
  orEmpty,
  isYamlTrue,
  profileKey,
  readStrategy,
  readText,
  SESSIONS_DIR,
  STRATEGIES_DIR,
} from "../lib/loaders";
import { groupByVendor, pairKey } from "../lib/models";
import { lastAnswer, messageCount, parseSession, renderTranscript } from "../lib/session";
import {
  chainTooBig,
  isModelName,
  isVendorName,
  modelLabel,
  readWorkflow,
  stepsText,
  type WorkflowStep,
} from "../lib/workflow";
import {
  checkName,
  profileYaml,
  renameSession,
  saveChain,
  saveOwnFile,
  saveStrategy,
  visibility,
} from "../lib/writers";
import { DRAFTS_DIR, errorText, PATTERNS_ROOT, PROFILES_DIR, shortTime, shownPath, WORKFLOWS_DIR } from "./deliver";
import { movePin, prefs } from "./storage";
import { OpenInEditor } from "./open-in-editor";
import { draftNote, restoreDraftAction } from "./draft-offer";
import { DRAFT_MAX_BYTES, same, useDraft } from "./use-draft";
import { useModelRows } from "./use-model-rows";

/** Saves, then confirms fabric lists the name; says so either way. */
async function savedAndListed(name: string, flag: string, what: string) {
  let names: string[];
  try {
    names = await listNames(prefs().fabricPath, flag);
  } catch (e) {
    await showFailureToast(e, {
      title: "Saved, but fabric didn't answer",
      message: errorText(e),
    });
    return;
  }
  if (visibility(name, names) === "visible")
    await showToast({ style: Toast.Style.Success, title: "Saved", message: `fabric lists ${name}` });
  else
    await showToast({
      style: Toast.Style.Failure,
      title: `Saved, but fabric doesn't list this ${what}`,
      message: `Check ${flag}`,
    });
}

/** A save error also shows on Name, the first field, which a long body scrolls out of view. */
export const saveFailed = (e: unknown) => showFailureToast(e, { title: "Couldn't save", message: errorText(e) });

/**
 * `fn` saves (and moves a renamed item's pin) before `onSaved` re-lists, re-reads pins and selects
 * the saved row. A failure lands on Name, so the cursor goes there; `nameRef` is that field's ref.
 * `clearDraft` runs only once `fn` has saved, so a failed save keeps the draft.
 */
function useSave(savedName: () => string, onSaved?: (name: string) => void, clearDraft?: () => Promise<void>) {
  const { pop } = useNavigation();
  const [error, setError] = useState<string>();
  const nameRef = useRef<Form.TextField>(null);
  const run = async (fn: () => void | Promise<void>, after: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
      nameRef.current?.focus();
      await saveFailed(e);
      return;
    }
    await clearDraft?.();
    onSaved?.(savedName());
    await after();
    pop();
  };
  return { error, setError, run, nameRef };
}

export function EditStrategy({
  name,
  copyOf,
  startName = "",
  onSaved,
}: {
  name?: string;
  copyOf?: string;
  /** What a new item's Name opens with, here and in the editors below. */
  startName?: string;
  onSaved?: (name: string) => void;
}) {
  const src = name ?? copyOf;
  const [json] = useState(() => (src ? readStrategy(src) : {}));
  const [opened] = useState(() => ({
    name: name ?? (copyOf ? `${copyOf}_copy` : startName),
    description: json?.description ?? "",
    prompt: json?.prompt ?? "",
  }));
  const [newName, setNewName] = useState(opened.name);
  const [description, setDescription] = useState(opened.description);
  const [prompt, setPrompt] = useState(opened.prompt);
  const { draft, dismiss, clear } = useDraft(
    name ? `draft.strategy.${name}` : copyOf ? `draft.copy-strategy.${copyOf}` : "draft.new-strategy",
    { name: newName, description, prompt },
    opened,
  );
  const { error, setError, run, nameRef } = useSave(() => newName.trim(), onSaved, clear);
  const file = join(STRATEGIES_DIR, `${newName || "…"}.json`);
  // Opening a malformed file blank would let Save write the blanks over it.
  if (!json)
    return (
      <Detail
        navigationTitle={`Strategy · ${src}`}
        markdown={`## Couldn't read this strategy\n\n\`${shownPath(join(STRATEGIES_DIR, `${src}.json`))}\` isn't valid JSON, so it isn't opened here (saving would replace it). Fix it in an editor, then try again.`}
        actions={
          <ActionPanel>
            <OpenInEditor target={join(STRATEGIES_DIR, `${src}.json`)} />
          </ActionPanel>
        }
      />
    );
  return (
    <Form
      navigationTitle={name ? `Edit Strategy · ${name}` : "New Strategy"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save"
            icon={Icon.SaveDocument}
            onSubmit={() =>
              run(
                async () => {
                  saveStrategy(STRATEGIES_DIR, PATTERNS_ROOT, {
                    name: newName.trim(),
                    description,
                    prompt,
                    previousName: name,
                  });
                  await movePin("strategy", name, newName.trim());
                },
                () => savedAndListed(newName.trim(), "--liststrategies", "strategy"),
              )
            }
          />
          {draft &&
            restoreDraftAction(draft, (d) => {
              setNewName(d.name);
              setDescription(d.description);
              setPrompt(d.prompt);
              dismiss();
            })}
          {name && <OpenInEditor target={file} shortcut={Keyboard.Shortcut.Common.Open} />}
        </ActionPanel>
      }
    >
      {draft && draftNote(draft)}
      <Form.TextField
        id="name"
        ref={nameRef}
        title="Name"
        value={newName}
        error={error}
        onChange={(v) => {
          setNewName(v);
          setError(undefined);
        }}
      />
      <Form.TextField id="description" title="Description" value={description} onChange={setDescription} />
      <Form.TextArea
        id="prompt"
        title="Prompt"
        value={prompt}
        onChange={setPrompt}
        placeholder="Text fabric adds to the prompt of any run that uses this strategy."
      />
      <Form.Description title="Saved in" text={shownPath(file)} />
    </Form>
  );
}

export function EditContext({
  name,
  startName = "",
  onSaved,
}: {
  name?: string;
  startName?: string;
  onSaved?: (name: string) => void;
}) {
  const [opened] = useState(() => ({
    name: name ?? startName,
    text: name ? (readText(join(CONTEXTS_DIR, name)) ?? "") : "",
  }));
  const [newName, setNewName] = useState(opened.name);
  const [text, setText] = useState(opened.text);
  const { draft, dismiss, clear } = useDraft(
    name ? `draft.context.${name}` : "draft.new-context",
    { name: newName, text },
    opened,
  );
  const { error, setError, run, nameRef } = useSave(() => newName.trim(), onSaved, clear);
  return (
    <Form
      navigationTitle={name ? `Edit Context · ${name}` : "New Context"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save"
            icon={Icon.SaveDocument}
            onSubmit={() =>
              run(
                async () => {
                  saveOwnFile(CONTEXTS_DIR, checkedName(newName), text, PATTERNS_ROOT, name);
                  await movePin("context", name, newName.trim());
                },
                () => savedAndListed(newName.trim(), "--listcontexts", "context"),
              )
            }
          />
          {draft &&
            restoreDraftAction(draft, (d) => {
              setNewName(d.name);
              setText(d.text);
              dismiss();
            })}
        </ActionPanel>
      }
    >
      {draft && draftNote(draft)}
      <Form.TextField
        id="name"
        ref={nameRef}
        title="Name"
        value={newName}
        error={error}
        onChange={(v) => {
          setNewName(v);
          setError(undefined);
        }}
      />
      <Form.TextArea
        id="text"
        title="Text"
        value={text}
        onChange={setText}
        placeholder="Background fabric puts in front of the pattern on every run that uses this context: your role, house style, domain facts."
      />
      <Form.Description title="Saved in" text={shownPath(join(CONTEXTS_DIR, newName || "…"))} />
    </Form>
  );
}

const checkedName = (v: string) => checkName(v.trim());

/** A Config's fields as saved; a new one (no name) starts blank. */
function readProfile(name?: string) {
  const yaml = (name && readText(join(PROFILES_DIR, `${name}.yaml`))) || "";
  return {
    model: profileKey(yaml, "model") ?? "",
    vendor: profileKey(yaml, "vendor") ?? "",
    temperature: profileKey(yaml, "temperature") ?? "",
    topp: profileKey(yaml, "topp") ?? "",
    suppressThink: isYamlTrue(profileKey(yaml, "suppressThink")),
  };
}

/** A Model value's halves. Unlike `parsePairKey`, keeps a model whose vendor is blank. */
const pairParts = (key: string) => {
  const bar = key.indexOf("|");
  return { vendor: key.slice(0, Math.max(bar, 0)), model: key.slice(bar + 1) };
};

export function EditProfile({
  name,
  startName = "",
  onSaved,
}: {
  name?: string;
  startName?: string;
  onSaved?: (name: string) => void;
}) {
  const [start] = useState(() => readProfile(name));
  // The Model value is a vendor|model pair key, as on the Run form; "" lets fabric choose. The saved pair
  // keys the same way (vendor blank when the file names none) and stays an item while fabric doesn't list
  // it, so a hand-written Config's model and vendor round-trip unchanged.
  const savedKey = start.model && `${start.vendor}|${start.model}`;
  const [opened] = useState({
    name: name ?? startName,
    model: savedKey,
    temperature: start.temperature,
    topp: start.topp,
    suppressThink: start.suppressThink,
  });
  const [newName, setNewName] = useState(opened.name);
  const [model, setModel] = useState(savedKey);
  const [temperature, setTemperature] = useState(start.temperature);
  const [topp, setTopp] = useState(start.topp);
  const [suppressThink, setSuppressThink] = useState(start.suppressThink);
  const { draft, dismiss, clear } = useDraft(
    name ? `draft.config.${name}` : "draft.new-config",
    { name: newName, model, temperature, topp, suppressThink },
    opened,
  );
  const { error, setError, run, nameRef } = useSave(() => newName.trim(), onSaved, clear);
  const { rows } = useModelRows(prefs().fabricPath);
  const pair = model === savedKey ? start : pairParts(model);
  const listed = (key: string) => rows?.some((r) => pairKey(r) === key);
  return (
    <Form
      navigationTitle={name ? `Config · ${name}` : "New Config"}
      isLoading={!rows}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save"
            icon={Icon.SaveDocument}
            onSubmit={() =>
              run(
                async () => {
                  saveOwnFile(
                    PROFILES_DIR,
                    `${checkedName(newName)}.yaml`,
                    profileYaml({ model: pair?.model, vendor: pair?.vendor, temperature, topp, suppressThink }),
                    PATTERNS_ROOT,
                    name && `${name}.yaml`,
                  );
                  await movePin("profile", name, newName.trim());
                },
                async () => void (await showToast({ style: Toast.Style.Success, title: "Saved" })),
              )
            }
          />
          {draft &&
            restoreDraftAction(draft, (d) => {
              setNewName(d.name);
              setModel(d.model);
              setTemperature(d.temperature);
              setTopp(d.topp);
              setSuppressThink(d.suppressThink);
              dismiss();
            })}
          {name && (
            <OpenInEditor target={join(PROFILES_DIR, `${name}.yaml`)} shortcut={Keyboard.Shortcut.Common.Open} />
          )}
        </ActionPanel>
      }
    >
      {draft && draftNote(draft)}
      <Form.TextField
        id="name"
        ref={nameRef}
        title="Name"
        value={newName}
        error={error}
        onChange={(v) => {
          setNewName(v);
          setError(undefined);
        }}
      />
      <Form.Dropdown id="model" title="Model" value={model} onChange={setModel}>
        <Form.Dropdown.Item value="" title="Let fabric choose" />
        {savedKey && !listed(savedKey) && (
          <Form.Dropdown.Item
            value={savedKey}
            title={`${start.model} (saved; ${start.vendor ? `${start.vendor} doesn't list it` : "no vendor"})`}
          />
        )}
        {/* A restored draft's model stays an item too, while the list loads or once fabric has dropped it. */}
        {model && model !== savedKey && !listed(model) && <Form.Dropdown.Item value={model} title={pair.model} />}
        {groupByVendor(rows ?? []).map(([vendor, rs]) => (
          <Form.Dropdown.Section key={vendor} title={vendor}>
            {rs.map((r) => (
              <Form.Dropdown.Item key={pairKey(r)} value={pairKey(r)} title={r.model} />
            ))}
          </Form.Dropdown.Section>
        ))}
      </Form.Dropdown>
      <Form.TextField
        id="temperature"
        title="Temperature"
        placeholder="0.7"
        value={temperature}
        onChange={setTemperature}
      />
      <Form.TextField id="topp" title="Top P" placeholder="0.9" value={topp} onChange={setTopp} />
      <Form.Checkbox
        id="suppressThink"
        title="Options"
        label="Strip <think> tags from the answer"
        value={suppressThink}
        onChange={setSuppressThink}
      />
      <Form.Description text="A config holds model settings only, never a pattern, and is used only by runs you pick it for (Config on the Run form). It is saved as a fabric --config file; blank fields are left out." />
    </Form>
  );
}

export function ViewSession({
  name: initialName,
  onContinue,
  onRenamed,
  onDelete,
}: {
  name: string;
  onContinue: (name: string) => void;
  onRenamed: () => void;
  /** Resolves true once the session is deleted; the view then closes, so nothing can act on it. */
  onDelete: (name: string) => Promise<boolean>;
}) {
  // A rename pops back here, so this view tracks the name the session has now.
  const [name, setName] = useState(initialName);
  const { push, pop } = useNavigation();
  const file = join(SESSIONS_DIR, `${name}.json`);
  let md: string;
  let count = "unknown";
  let last: string | undefined;
  try {
    const msgs = parseSession(readText(file) ?? "[]");
    md = renderTranscript(msgs);
    const c = messageCount(msgs);
    count = `${c.turns}${c.system ? " plus the system prompt" : ""}`;
    last = lastAnswer(msgs);
  } catch (e) {
    md = `_Couldn't read this session: ${errorText(e)}_`;
  }
  return (
    <Detail
      navigationTitle={`Session · ${name}`}
      markdown={md}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Messages" text={count} />
          <Detail.Metadata.Label title="File" text={shownPath(file)} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action title="Continue" icon={Icon.Bubble} onAction={() => onContinue(name)} />
          {last && (
            <Action.CopyToClipboard title="Copy Last Answer" content={last} shortcut={Keyboard.Shortcut.Common.Copy} />
          )}
          <Action
            title="Rename"
            icon={Icon.Pencil}
            shortcut={Keyboard.Shortcut.Common.Edit}
            onAction={() =>
              push(
                <RenameSession
                  name={name}
                  onSaved={(renamed) => {
                    setName(renamed);
                    onRenamed();
                  }}
                />,
              )
            }
          />
          <Action
            title="Delete"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={async () => {
              // Staying open would leave Continue to recreate the session, empty.
              if (await onDelete(name)) pop();
            }}
          />
        </ActionPanel>
      }
    />
  );
}

export function RenameSession({ name, onSaved }: { name: string; onSaved?: (newName: string) => void }) {
  const [newName, setNewName] = useState(name);
  const { error, setError, run, nameRef } = useSave(() => newName.trim(), onSaved);
  return (
    <Form
      navigationTitle={`Rename Session · ${name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Rename"
            onSubmit={() =>
              run(
                async () => {
                  try {
                    renameSession(SESSIONS_DIR, name, newName.trim(), PATTERNS_ROOT);
                  } catch (e) {
                    if ((e as NodeJS.ErrnoException).code === "EEXIST")
                      throw new Error("A session with that name exists");
                    throw e;
                  }
                  await movePin("session", name, newName.trim());
                },
                () => savedAndListed(newName.trim(), "--listsessions", "session"),
              )
            }
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        ref={nameRef}
        title="New Name"
        value={newName}
        error={error}
        onChange={(v) => {
          setNewName(v);
          setError(undefined);
        }}
      />
    </Form>
  );
}

// ---- chains: fabric workflow JSON, edited as a list of steps ----

/** A chain's file read for editing: its steps, or why it can't be opened here. Patterns are checked on Save. */
function readChain(name: string): { steps: WorkflowStep[] } | { error: string } {
  // No installed list: a chain whose pattern was deleted still opens to be fixed.
  const parsed = readWorkflow(join(WORKFLOWS_DIR, `${name}.json`));
  return parsed.ok ? { steps: parsed.workflow.steps } : { error: parsed.reason };
}

/** What a step says, whatever order its keys are in, short enough for a storage key. */
const stepDigest = (s: WorkflowStep) =>
  createHash("sha256")
    .update(JSON.stringify([s.pattern, s.input, s.variables, s.model, s.vendor]))
    .digest("hex")
    .slice(0, 16);

/** Where a chain's step drafts are kept; a new chain has no name yet. */
const stepDrafts = (chain = "") => `draft.chain-step.${chain}/`;

/** A step and its draft's key, which stays with it through moves and removals. */
interface ChainStep {
  step: WorkflowStep;
  key: string;
}

/** Keys a chain's file gives the same way each visit, so a step's draft is found again; a number tells identical steps apart. */
const keyed = (steps: WorkflowStep[], chain?: string): ChainStep[] => {
  const bases = steps.map((s) => `${stepDrafts(chain)}${s.pattern}/${stepDigest(s)}`);
  return steps.map((step, i) => ({
    step,
    key: `${bases[i]}/${bases.slice(0, i).filter((b) => b === bases[i]).length}`,
  }));
};

/** Deletes every step draft of these chains, including those of steps since removed. */
async function clearStepDrafts(...chains: (string | undefined)[]) {
  const all = Object.keys(await LocalStorage.allItems());
  const left = all.filter((k) => chains.some((c) => k.startsWith(stepDrafts(c))));
  await Promise.all(left.map((k) => LocalStorage.removeItem(k)));
}

export function EditChain({
  name,
  startName,
  onSaved,
}: {
  name?: string;
  startName?: string;
  onSaved?: (name: string) => void;
}) {
  const { push, pop } = useNavigation();
  const [start] = useState(() => (name ? readChain(name) : { steps: [] }));
  const [opened] = useState<{ steps: WorkflowStep[]; keys?: string[] }>(() => ({
    steps: "steps" in start ? start.steps : [],
  }));
  const [chain, setChain] = useState(() => keyed(opened.steps, name));
  const steps = chain.map((c) => c.step);
  // The keys go in the draft too: once steps have moved or gone, the steps alone can't say whose draft is whose.
  const { draft, dismiss, clear, tooBig } = useDraft(
    name ? `draft.chain.${name}` : "draft.new-chain",
    same(steps, opened.steps) ? opened : { steps, keys: chain.map((c) => c.key) },
    opened,
    // Done hands a step's draft over to the chain's, so whatever fitted there fits here (ISC-157.3).
    // That can be megabytes, so it goes in a file (ISC-157.5).
    { dir: DRAFTS_DIR, maxBytes: DRAFT_MAX_BYTES * (steps.length + 1) },
  );
  const { data: patterns } = usePromise(() => orEmpty(listNames(prefs().fabricPath, "--listpatterns")));
  const installed = useMemo(() => new Set(patterns ?? []), [patterns]);
  const file = join(WORKFLOWS_DIR, `${name}.json`);
  // Opening a file that isn't a chain blank would let Save write the blanks over it.
  if ("error" in start)
    return (
      <Detail
        navigationTitle={`Chain · ${name}`}
        markdown={`## Couldn't open this chain\n\n\`${shownPath(file)}\`: ${start.error}. Fix it in an editor, then try again.`}
        actions={
          <ActionPanel>
            <OpenInEditor target={file} />
          </ActionPanel>
        }
      />
    );

  const stepForm = (at: number, editing?: ChainStep) =>
    push(
      <StepForm
        step={editing?.step}
        patterns={patterns ?? []}
        draftKey={editing?.key ?? `${stepDrafts(name)}new`}
        onSubmit={(step) => {
          // A key of its own, never one an earlier step's draft may still be under.
          const done = { step, key: stepDrafts(name) + randomUUID() };
          setChain((all) => (editing ? all.map((x, i) => (i === at ? done : x)) : [...all, done]));
        }}
      />,
    );
  const move = (i: number, by: -1 | 1) =>
    setChain((all) => {
      const j = i + by;
      if (j < 0 || j >= all.length) return all;
      const next = [...all];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const add = (
    <Action
      title="Add Step"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      onAction={() => stepForm(steps.length)}
    />
  );
  const save = (
    <Action
      title="Save Chain"
      icon={Icon.SaveDocument}
      shortcut={Keyboard.Shortcut.Common.Save}
      onAction={() =>
        push(
          <SaveChainAs
            steps={steps}
            installed={installed}
            previousName={name}
            startName={startName}
            onSaved={(n) => {
              void clear();
              void clearStepDrafts(name, n).catch(() => undefined);
              onSaved?.(n);
              pop(); // closes Save chain as…; useSave's own pop then closes the editor
            }}
          />,
        )
      }
    />
  );
  const restore =
    draft &&
    restoreDraftAction(draft, (d) => {
      const { steps, keys } = d;
      setChain(keys ? steps.map((step, i) => ({ step, key: keys[i] })) : keyed(steps, name));
      dismiss();
    });
  return (
    <List navigationTitle={name ? `Edit Chain · ${name}` : "New Chain"} isLoading={!patterns}>
      <List.EmptyView
        title="No steps yet"
        description="Press ⌘N to add the first pattern. Each step's answer is the next step's input."
        actions={<ActionPanel>{patterns && add}</ActionPanel>}
      />
      {steps.map((s, i) => (
        <List.Item
          key={`${i}:${s.pattern}`}
          title={s.pattern}
          subtitle={[s.model && modelLabel(s.model, s.vendor), s.input !== undefined && "own input"]
            .filter(Boolean)
            .join(" · ")}
          icon={{ source: Icon.Document, tintColor: Color.Blue }}
          accessories={[
            ...(patterns && !installed.has(s.pattern)
              ? [{ tag: { value: "not installed", color: Color.Orange } }]
              : []),
            { text: `${i + 1}/${steps.length}` },
          ]}
          actions={
            <ActionPanel>
              <Action title="Edit Step" icon={Icon.Pencil} onAction={() => stepForm(i, chain[i])} />
              {/* Both need the pattern list: a step form with no patterns, or a Save that calls every step
                  "not installed", is what ⌘N or ⌘S would give in the first second. */}
              {patterns && save}
              {patterns && add}
              <Action
                title="Move Earlier"
                icon={Icon.ArrowUp}
                shortcut={Keyboard.Shortcut.Common.MoveUp}
                onAction={() => move(i, -1)}
              />
              <Action
                title="Move Later"
                icon={Icon.ArrowDown}
                shortcut={Keyboard.Shortcut.Common.MoveDown}
                onAction={() => move(i, 1)}
              />
              <Action
                title="Remove Step"
                icon={Icon.Trash}
                // Not Destructive: nothing on disk changes until Save Chain.
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() => setChain((all) => all.filter((_, j) => j !== i))}
              />
              {restore}
              {name && <OpenInEditor target={file} shortcut={Keyboard.Shortcut.Common.Open} />}
            </ActionPanel>
          }
        />
      ))}
      {/* Last, so its late arrival never moves the selected step. The title says what the editors' draft note does. */}
      {draft && (
        <List.Section title="Draft" subtitle="Until you restore it, new changes aren't kept as a draft">
          <List.Item
            id="draft"
            title={`Unsaved draft from ${shortTime(draft.savedAt)}`}
            subtitle={stepsText(draft.values.steps)}
            icon={Icon.Undo}
            actions={
              <ActionPanel>
                {restore}
                {patterns && add}
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      {tooBig && !draft && (
        // A row, since a section with none isn't drawn.
        <List.Section title="Draft">
          <List.Item
            id="too-big"
            title="Too big to keep as a draft"
            subtitle={
              chainTooBig(steps)
                ? "Too big to save too (over 1 MB): shorten a step's own input"
                : "Save the chain (⌘S) to keep it"
            }
            icon={Icon.Warning}
            actions={<ActionPanel>{patterns && save}</ActionPanel>}
          />
        </List.Section>
      )}
    </List>
  );
}

/** One step: its pattern, and optionally its own model, vendor and input. Variables in the file are kept. */
export function StepForm({
  step,
  patterns,
  draftKey,
  onSubmit,
}: {
  step?: WorkflowStep;
  patterns: string[];
  draftKey: string;
  onSubmit: (step: WorkflowStep) => void;
}) {
  const { pop } = useNavigation();
  const [opened] = useState({
    pattern: step?.pattern ?? patterns[0] ?? "",
    model: step?.model ?? "",
    vendor: step?.vendor ?? "",
    input: step?.input ?? "",
  });
  const [pattern, setPattern] = useState(opened.pattern);
  const [model, setModel] = useState(opened.model);
  const [vendor, setVendor] = useState(opened.vendor);
  const [input, setInput] = useState(opened.input);
  const { draft, dismiss, clear } = useDraft(draftKey, { pattern, model, vendor, input }, opened);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const names = patterns.includes(pattern) || !pattern ? patterns : [pattern, ...patterns];
  return (
    <Form
      navigationTitle={step ? `Edit Step · ${step.pattern}` : "Add Step"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Done"
            icon={Icon.Check}
            onSubmit={() => {
              const e = {
                pattern: pattern ? undefined : "Choose a pattern",
                model: model.trim() && !isModelName(model.trim()) ? "Not a model name" : undefined,
                vendor: vendor.trim() && !isVendorName(vendor.trim()) ? "Not a vendor name" : undefined,
                input: input.includes("\0") ? "Can't hold a NUL byte" : undefined,
              };
              setErrors(e);
              if (Object.values(e).some(Boolean)) return;
              // A step's variables belong to its pattern; another pattern has other variables.
              const variables = step?.pattern === pattern ? step.variables : undefined;
              void clear(); // the step is now the chain's to keep
              onSubmit({
                pattern,
                ...(input ? { input } : {}),
                ...(variables ? { variables } : {}),
                ...(model.trim() ? { model: model.trim() } : {}),
                ...(vendor.trim() ? { vendor: vendor.trim() } : {}),
              });
              pop();
            }}
          />
          {draft &&
            restoreDraftAction(draft, (d) => {
              setPattern(d.pattern);
              setModel(d.model);
              setVendor(d.vendor);
              setInput(d.input);
              dismiss();
            })}
        </ActionPanel>
      }
    >
      {draft && draftNote(draft)}
      <Form.Dropdown id="pattern" title="Pattern" value={pattern} onChange={setPattern} error={errors.pattern}>
        {names.map((n) => (
          <Form.Dropdown.Item key={n} value={n} title={n} />
        ))}
      </Form.Dropdown>
      <Form.TextField
        id="model"
        title="Model"
        placeholder="Blank: the run's model, else fabric's"
        value={model}
        error={errors.model}
        onChange={setModel}
        info="This step's own model wins over the one picked when the chain runs."
      />
      <Form.TextField
        id="vendor"
        title="Vendor"
        placeholder="e.g. Ollama"
        value={vendor}
        error={errors.vendor}
        onChange={setVendor}
      />
      <Form.TextArea
        id="input"
        title="Own Input"
        placeholder="Blank: the previous step's answer (the run's input for step 1)"
        value={input}
        error={errors.input}
        onChange={setInput}
      />
    </Form>
  );
}

/** Names the chain and saves it; a refusal (a repeat, a path, a missing pattern) lands on Name. */
export function SaveChainAs({
  steps,
  installed,
  previousName,
  startName = "",
  onSaved,
}: {
  steps: WorkflowStep[];
  installed: ReadonlySet<string>;
  previousName?: string;
  startName?: string;
  onSaved?: (name: string) => void;
}) {
  const [newName, setNewName] = useState(previousName ?? startName);
  const { error, setError, run, nameRef } = useSave(() => newName.trim(), onSaved);
  return (
    <Form
      navigationTitle="Save Chain As"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save"
            icon={Icon.SaveDocument}
            onSubmit={() =>
              run(
                async () => {
                  saveChain(WORKFLOWS_DIR, PATTERNS_ROOT, { name: newName.trim(), steps, previousName }, installed);
                  await movePin("workflow", previousName, newName.trim());
                },
                async () => void (await showToast({ style: Toast.Style.Success, title: "Saved" })),
              )
            }
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        ref={nameRef}
        title="Name"
        value={newName}
        error={error}
        onChange={(v) => {
          setNewName(v);
          setError(undefined);
        }}
      />
      <Form.Description title="Steps" text={stepsText(steps) || "None"} />
      <Form.Description title="Saved in" text={shownPath(join(WORKFLOWS_DIR, `${newName || "…"}.json`))} />
    </Form>
  );
}
