import { Action, ActionPanel, Form, popToRoot, showToast, Toast } from "@raycast/api";
import { useState } from "react";
import { saveHidden, useHiddenMachines } from "./hidden-machines";
import { Machine } from "./model";
import { machineIcon } from "./presentation";
import { useActivity } from "./use-activity";

function Picker({
  id,
  title,
  info,
  machines,
  value,
  onChange,
}: {
  id: string;
  title: string;
  info: string;
  machines: Machine[];
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const known = new Set(machines.map((m) => m.id));
  return (
    <Form.TagPicker id={id} title={title} info={info} placeholder="None hidden" value={value} onChange={onChange}>
      {machines.map((m) => (
        <Form.TagPicker.Item key={m.id} value={m.id} title={m.name} icon={machineIcon(m).value} />
      ))}
      {value
        .filter((v) => !known.has(v))
        .map((v, i) => (
          <Form.TagPicker.Item key={v} value={v} title={"Unlinked or unavailable machine " + (i + 1)} />
        ))}
    </Form.TagPicker>
  );
}

function Editor({
  loading,
  machines,
  initial,
}: {
  loading: boolean;
  machines: Machine[];
  initial: { environments: string[]; threads: string[] };
}) {
  const [environments, setEnvironments] = useState(initial.environments);
  const [threads, setThreads] = useState(initial.threads);
  async function save() {
    await Promise.all([saveHidden("environments", environments), saveHidden("threads", threads)]);
    await showToast({ style: Toast.Style.Success, title: "Hidden environments saved" });
    await popToRoot();
  }
  return (
    <Form
      isLoading={loading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Hidden Environments" onSubmit={save} />
        </ActionPanel>
      }
    >
      <Form.Description text="Hidden machines are left out of every card of that widget. Show T3 Code Activity still lists them." />
      <Picker
        id="environments"
        title="Environments Widget"
        info="Machines left out of Environments cards."
        machines={machines}
        value={environments}
        onChange={setEnvironments}
      />
      <Picker
        id="threads"
        title="Thread Updates Widget"
        info="Machines whose threads are left out of Thread Updates cards."
        machines={machines}
        value={threads}
        onChange={setThreads}
      />
    </Form>
  );
}

export default function HiddenEnvironments() {
  const { machines, loading } = useActivity("environments");
  const environments = useHiddenMachines("environments");
  const threads = useHiddenMachines("threads");
  if (!environments.hidden || !threads.hidden) return <Form isLoading />;
  return (
    <Editor
      loading={loading}
      machines={machines}
      initial={{ environments: [...environments.hidden], threads: [...threads.hidden] }}
    />
  );
}
