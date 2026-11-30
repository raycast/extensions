/**
 * Run TextArray Chain — a chain is a saved sequence of tools (trim → sort →
 * dedupe). Run one on the selected text or clipboard, or build a new one.
 * Chains live in Raycast's LocalStorage and run with each tool's saved options.
 */
import { useEffect, useMemo, useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  Detail,
  Form,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  showToast,
  useNavigation,
} from "@raycast/api";
import { catalog } from "./catalog.gen";
import {
  NO_INPUT,
  type Chain,
  type RunResult,
  deliver,
  readChains,
  readInput,
  runChain,
  targetDeeplink,
  toolBySlug,
  writeChains,
} from "./lib";

const MAX_STEPS = 5;
const STEP_IDS = Array.from({ length: MAX_STEPS }, (_, i) => `step${i + 1}`);

function describe(chain: Chain): string {
  return chain.steps.map((s) => toolBySlug(s)?.name ?? s).join(" → ");
}

/** Transform tools by category, for the step dropdowns. */
function useStepChoices() {
  return useMemo(() => {
    const groups = new Map<string, { slug: string; name: string }[]>();
    for (const t of catalog) {
      if (t.mode !== "transform") continue;
      const list = groups.get(t.category) ?? [];
      list.push({ slug: t.slug, name: t.name });
      groups.set(t.category, list);
    }
    return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, []);
}

function ChainForm(props: { chain?: Chain; onSaved: () => void }) {
  const { chain, onSaved } = props;
  const { pop } = useNavigation();
  const choices = useStepChoices();
  const [nameError, setNameError] = useState<string | undefined>();
  const [stepError, setStepError] = useState<string | undefined>();

  async function save(values: Form.Values) {
    const name = String(values.name ?? "").trim();
    const steps = STEP_IDS.map((id) => String(values[id] ?? "")).filter(
      Boolean,
    );
    const chains = await readChains();
    if (!name) return setNameError("Give the chain a name");
    if (
      chains.some(
        (c) =>
          c.id !== chain?.id && c.name.toLowerCase() === name.toLowerCase(),
      )
    ) {
      return setNameError("A chain with this name already exists");
    }
    if (steps.length === 0) return setStepError("Add at least one step");
    const next: Chain = {
      id:
        chain?.id ??
        `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      name,
      steps,
    };
    await writeChains(
      chain
        ? chains.map((c) => (c.id === chain.id ? next : c))
        : [...chains, next],
    );
    await showToast({
      style: Toast.Style.Success,
      title: "Chain saved",
      message: name,
    });
    onSaved();
    pop();
  }

  return (
    <Form
      navigationTitle={chain ? "Edit chain" : "New chain"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Chain"
            icon={Icon.Check}
            onSubmit={save}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Name"
        placeholder="Clean list"
        defaultValue={chain?.name}
        error={nameError}
        onChange={() => setNameError(undefined)}
      />
      <Form.Description text="Each step runs on the previous step's output. Leave a step empty to skip it." />
      {STEP_IDS.map((id, i) => (
        <Form.Dropdown
          key={id}
          id={id}
          title={`Step ${i + 1}`}
          defaultValue={chain?.steps[i] ?? ""}
          error={i === 0 ? stepError : undefined}
          onChange={() => i === 0 && setStepError(undefined)}
        >
          <Form.Dropdown.Item value="" title="None" />
          {choices.map(([category, tools]) => (
            <Form.Dropdown.Section key={category} title={category}>
              {tools.map((t) => (
                <Form.Dropdown.Item
                  key={t.slug}
                  value={t.slug}
                  title={t.name}
                />
              ))}
            </Form.Dropdown.Section>
          ))}
        </Form.Dropdown>
      ))}
    </Form>
  );
}

function ChainResult(props: { chain: Chain; input: string }) {
  const { chain, input } = props;
  const [res, setRes] = useState<RunResult | undefined>();
  useEffect(() => {
    runChain(chain, input).then(setRes);
  }, [chain, input]);
  const text = res?.error ?? res?.output ?? "";
  return (
    <Detail
      isLoading={res === undefined}
      navigationTitle={chain.name}
      markdown={res ? `\`\`\`\`\n${text}\n\`\`\`\`` : ""}
      actions={
        res && !res.error ? (
          <ActionPanel>
            <Action
              title="Paste Result to App"
              icon={Icon.Clipboard}
              onAction={() => deliver(text, res.tally ?? "")}
            />
            <Action.CopyToClipboard
              title="Copy Result to Clipboard"
              content={text}
            />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}

export default function Command() {
  const [chains, setChains] = useState<Chain[] | undefined>();
  const [input, setInput] = useState("");

  const reload = () => readChains().then(setChains);
  useEffect(() => {
    reload();
    readInput().then(setInput);
  }, []);

  async function run(chain: Chain) {
    if (!input) {
      await showToast({ style: Toast.Style.Failure, title: NO_INPUT });
      return;
    }
    const res = await runChain(chain, input);
    if (res.error || res.output === undefined) {
      await showToast({
        style: Toast.Style.Failure,
        title: chain.name,
        message: res.error,
      });
      return;
    }
    await deliver(res.output, res.tally ?? "");
  }

  async function remove(chain: Chain) {
    const ok = await confirmAlert({
      title: `Delete "${chain.name}"?`,
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!ok) return;
    await writeChains((await readChains()).filter((c) => c.id !== chain.id));
    await reload();
  }

  const create = (
    <Action.Push
      title="New Chain"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<ChainForm onSaved={reload} />}
    />
  );

  return (
    <List
      isLoading={chains === undefined}
      searchBarPlaceholder="Search chains…"
      navigationTitle={input ? `Chains · ${input.length} chars in` : "Chains"}
    >
      <List.EmptyView
        icon={Icon.Link}
        title="No chains yet"
        description="A chain runs several tools in a row. Press ⌘N to build one."
        actions={<ActionPanel>{create}</ActionPanel>}
      />
      {chains?.map((chain) => (
        <List.Item
          key={chain.id}
          icon={Icon.Link}
          title={chain.name}
          subtitle={describe(chain)}
          accessories={[
            {
              text: `${chain.steps.length} step${chain.steps.length === 1 ? "" : "s"}`,
            },
          ]}
          actions={
            <ActionPanel>
              <ActionPanel.Section>
                <Action
                  title="Paste Result to App"
                  icon={Icon.Clipboard}
                  onAction={() => run(chain)}
                />
                <Action.Push
                  title="Preview Result"
                  icon={Icon.Eye}
                  target={<ChainResult chain={chain} input={input} />}
                />
                <Action.CopyToClipboard
                  title="Copy Chain Deeplink"
                  content={targetDeeplink(chain.name)}
                  shortcut={{
                    macOS: { modifiers: ["cmd", "shift"], key: "d" },
                    Windows: { modifiers: ["ctrl", "shift"], key: "d" },
                  }}
                />
              </ActionPanel.Section>
              <ActionPanel.Section>
                {create}
                <Action.Push
                  title="Edit Chain"
                  icon={Icon.Pencil}
                  target={<ChainForm chain={chain} onSaved={reload} />}
                />
                <Action
                  title="Delete Chain"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  onAction={() => remove(chain)}
                />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
