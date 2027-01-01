import { Action, ActionPanel, Detail, Form, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { rm } from "node:fs/promises";
import { useState } from "react";
import { type Change, compareSettings } from "./compare.ts";
import { loadCatalog } from "./installed.ts";
import { readStates, requestBetween, type States, wasApplied } from "./plan.ts";
import { readSettings } from "./rayconfig.ts";
import { latestExports, loadRecord, PATCH_PATH } from "./storage.ts";

function Result(props: { titles: Map<string, string>; others: Change[]; requested: States; now: States }) {
  const ids = Object.keys(props.requested);
  const failed = ids.filter((id) => props.now[id] !== props.requested[id]);
  const line = (id: string) => `- ${props.titles.get(id) ?? id}: ${props.now[id] ? "on" : "off"}`;
  const markdown = [
    ids.length === 0
      ? "# No change was requested between these exports"
      : `# ${ids.length - failed.length} of ${ids.length} changes applied`,
    ...(failed.length > 0 ? ["## Not applied", failed.map(line).join("\n")] : []),
    props.others.length === 0 ? "## No other setting changed" : `## Other changes: ${props.others.length}`,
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

  const { isLoading } = usePromise(latestExports, [], {
    onData: ([newest, previous]) => {
      if (newest) setAfter((current) => (current.length > 0 ? current : [newest]));
      if (previous) setBefore((current) => (current.length > 0 ? current : [previous]));
    },
  });

  async function submit({ password }: { password: string }) {
    if (!before[0] || !after[0]) {
      await showToast({ style: Toast.Style.Failure, title: "Choose both export files" });
      return;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: "Comparing" });
    try {
      const first = await readSettings(before[0], password);
      const second = await readSettings(after[0], password);
      const requested = requestBetween(await loadRecord(), first.header.exportedAt, second.header.exportedAt);
      const catalog = await loadCatalog();
      const titles = new Map(
        catalog.flatMap((group) => group.items.map((item) => [item.id, `${group.title}: ${item.title}`] as const)),
      );
      const others = compareSettings(first.settings, second.settings, requested).filter((change) => !change.expected);
      const now = readStates(catalog, second.settings);
      // The settings file is still needed until these exports show that it was imported.
      if (wasApplied(requested, readStates(catalog, first.settings), now)) await rm(PATCH_PATH, { force: true });
      await toast.hide();
      push(<Result titles={titles} others={others} requested={requested} now={now} />);
    } catch (error) {
      await showFailureToast(error, { title: "Could not compare" });
    }
  }

  return (
    <Form
      isLoading={isLoading}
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
      <Form.PasswordField
        id="password"
        title="Export Passphrase"
        placeholder="Passphrase used for both exports"
        info="Used on this Mac only and never saved"
      />
    </Form>
  );
}
