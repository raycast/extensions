/**
 * Run TextArray Chain — a chain is a saved sequence of tools (trim → sort →
 * dedupe). Run one on the selected text or clipboard, or build a new one.
 * Chains live in Raycast's LocalStorage and run with each tool's saved options.
 */
import { useMemo } from "react";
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
import { useForm, usePromise } from "@raycast/utils";
import { catalog } from "./catalog.gen";
import {
  NO_INPUT,
  type Chain,
  deliver,
  fenced,
  findTool,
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
  const { data: existing = [] } = usePromise(readChains);

  const { handleSubmit, itemProps } = useForm<Record<string, string>>({
    initialValues: {
      name: chain?.name ?? "",
      ...Object.fromEntries(
        STEP_IDS.map((id, i) => [id, chain?.steps[i] ?? ""]),
      ),
    },
    validation: {
      name: (value) => {
        const name = (value ?? "").trim();
        if (!name) return "Give the chain a name";
        // A tool's slug or name already addresses that tool in Transform
        // Selection; a chain with the same name would be unreachable.
        if (findTool(name.toLowerCase())) {
          return "This is a tool name. Pick a different name";
        }
        if (
          existing.some(
            (c) =>
              c.id !== chain?.id && c.name.toLowerCase() === name.toLowerCase(),
          )
        ) {
          return "A chain with this name already exists";
        }
      },
      step1: (value) => {
        if (!value) return "Add at least one step";
      },
    },
    onSubmit: async (values) => {
      const name = values.name.trim();
      const steps = STEP_IDS.map((id) => values[id]).filter(Boolean);
      const chains = await readChains();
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
    },
  });

  return (
    <Form
      navigationTitle={chain ? "Edit Chain" : "New Chain"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Chain"
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        title="Name"
        placeholder="Clean list"
        {...itemProps.name}
      />
      <Form.Description text="Each step runs on the previous step's output. Leave a step empty to skip it." />
      {STEP_IDS.map((id, i) => (
        <Form.Dropdown key={id} title={`Step ${i + 1}`} {...itemProps[id]}>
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
  const { data: res } = usePromise(runChain, [chain, input]);
  const text = res?.error ?? res?.output ?? "";
  return (
    <Detail
      isLoading={res === undefined}
      navigationTitle={chain.name}
      markdown={res ? fenced(text) : ""}
      actions={
        res && !res.error ? (
          <ActionPanel>
            <Action
              title="Paste Result to App"
              icon={Icon.Clipboard}
              onAction={() => deliver(text, res.tally ?? "", { mode: "paste" })}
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
  const {
    data: chains,
    isLoading,
    revalidate: reload,
  } = usePromise(readChains);
  const { data: input = "" } = usePromise(readInput);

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
    await deliver(res.output, res.tally ?? "", { mode: "paste" });
  }

  async function remove(chain: Chain) {
    const ok = await confirmAlert({
      title: `Delete "${chain.name}"?`,
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!ok) return;
    await writeChains((await readChains()).filter((c) => c.id !== chain.id));
    reload();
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
    <List isLoading={isLoading} searchBarPlaceholder="Search chains…">
      <List.EmptyView
        icon={Icon.Link}
        title="No chains yet"
        description="A chain runs several tools in a row. Press ⌘N to build one."
        actions={<ActionPanel>{create}</ActionPanel>}
      />
      <List.Section
        title="Chains"
        subtitle={input ? `${input.length} chars in` : undefined}
      >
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
      </List.Section>
    </List>
  );
}
