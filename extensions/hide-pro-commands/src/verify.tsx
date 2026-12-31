import { Action, ActionPanel, Detail, Form, showToast, Toast, useNavigation } from "@raycast/api";
import { rm } from "node:fs/promises";
import { useEffect, useState } from "react";
import { type Change, compareSettings } from "./compare.ts";
import { loadCatalog } from "./installed.ts";
import { readStates, type States } from "./plan.ts";
import { readSettings } from "./rayconfig.ts";
import { latestExports, loadRecord, PATCH_PATH } from "./storage.ts";

function Result(props: { titles: Map<string, string>; others: Change[]; requested: States; now: States }) {
  const ids = Object.keys(props.requested);
  const failed = ids.filter((id) => props.now[id] !== props.requested[id]);
  const line = (id: string) => `- ${props.titles.get(id) ?? id}: ${props.now[id] ? "on" : "off"}`;
  const markdown = [
    `# ${ids.length - failed.length} of ${ids.length} changes applied`,
    ...(failed.length > 0 ? ["## Not applied", failed.map(line).join("\n")] : []),
    props.others.length === 0 ? "## No other setting changed" : `## ${props.others.length} other changes`,
    props.others.map((c) => `- \`${c.path}\`: \`${c.before}\` → \`${c.after}\``).join("\n"),
    "Search ranking and calculator history are not compared.",
  ].join("\n\n");
  return (
    <Detail
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Result" content={markdown} />
        </ActionPanel>
      }
    />
  );
}

export default function Command() {
  const { push } = useNavigation();
  const [before, setBefore] = useState<string[]>([]);
  const [after, setAfter] = useState<string[]>([]);

  useEffect(() => {
    latestExports().then(([newest, previous]) => {
      if (newest) setAfter([newest]);
      if (previous) setBefore([previous]);
    });
  }, []);

  async function submit({ password }: { password: string }) {
    if (!before[0] || !after[0]) {
      await showToast({ style: Toast.Style.Failure, title: "Choose both export files" });
      return;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: "Comparing" });
    try {
      const first = await readSettings(before[0], password);
      const second = await readSettings(after[0], password);
      const { changes: requested } = await loadRecord();
      const catalog = await loadCatalog();
      const titles = new Map(
        catalog.flatMap((group) => group.items.map((item) => [item.id, `${group.title}: ${item.title}`] as const)),
      );
      await rm(PATCH_PATH, { force: true });
      await toast.hide();
      push(
        <Result
          titles={titles}
          others={compareSettings(first.settings, second.settings, requested).filter((change) => !change.expected)}
          requested={requested}
          now={readStates(catalog, second.settings)}
        />,
      );
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not compare";
      toast.message = error instanceof Error ? error.message : String(error);
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Compare" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="before"
        title="Export Before"
        allowMultipleSelection={false}
        value={before}
        onChange={setBefore}
      />
      <Form.FilePicker
        id="after"
        title="Export After"
        allowMultipleSelection={false}
        value={after}
        onChange={setAfter}
      />
      <Form.PasswordField id="password" title="Export Passphrase" info="Used on this Mac only and never saved" />
    </Form>
  );
}
