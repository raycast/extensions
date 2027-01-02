import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Detail,
  Form,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { runCli } from "./cli";
import { buildArgs, Command, Field, friendly, getCommands, isRisky, overwrites } from "./commands";
import { Instance } from "./instances";
import { OneClientError } from "./oneclient";

const words = (text: string) =>
  text
    .replace(/[-_]/g, " ")
    .replace(/\brm\b/g, "remove")
    .replace(/\b[a-z]/g, (c) => c.toUpperCase());

const titleOf = ({ path }: Command) =>
  words((path[0] === "cluster" ? path.slice(1) : path.map((p) => (p === "clusters" ? "instances" : p))).join(" "));

function Output({ title, args }: { title: string; args: string[] }) {
  const [text, setText] = useState("");
  const [state, setState] = useState<"running" | "done" | "failed">("running");
  const started = useRef(false);
  const { pop } = useNavigation();
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const toast = await showToast({ style: Toast.Style.Animated, title });
      try {
        const output = await runCli(args, 30 * 60_000, (part) => setText((all) => all + part));
        setText(output);
        setState("done");
        toast.style = Toast.Style.Success;
        toast.title = `${title}: done`;
        if (!output.trim()) pop();
      } catch (error) {
        setState("failed");
        setText((error as Error).message);
        await showFailureToast(error, { title: `${title} failed` });
      }
    })();
  }, []);
  const url = text.match(/https:\/\/[^\s"'<>]+/)?.[0];
  const body = text.trim() || (state === "running" ? "Working…" : "");
  return (
    <Detail
      navigationTitle={title}
      isLoading={state === "running"}
      markdown={`# ${title}\n\n${body
        .split("\n")
        .map((line) => `    ${line}`)
        .join("\n")}`}
      actions={
        <ActionPanel>
          {url && <Action.OpenInBrowser url={url} />}
          <Action.CopyToClipboard title="Copy Output" content={text} />
        </ActionPanel>
      }
    />
  );
}

function useRun(command: Command, instance?: Instance) {
  const { push } = useNavigation();
  return async (values: Record<string, unknown> = {}) => {
    let args: string[];
    try {
      args = buildArgs(command, instance?.id, values);
    } catch (error) {
      await showFailureToast(error, { title: `Could not run ${titleOf(command)}` });
      return;
    }
    if (isRisky(command)) {
      const confirmed = await confirmAlert({
        title: `${titleOf(command)}${command.path[0] === "cluster" && instance ? ` in ${instance.name}` : ""}?`,
        message: `${command.about}${overwrites(command) ? ". It can replace files that are already there." : ""}\n\noneclient ${args.join(" ")}`,
        primaryAction: { title: titleOf(command), style: Alert.ActionStyle.Destructive },
      });
      if (!confirmed) return;
    }
    push(<Output title={titleOf(command)} args={args} />);
  };
}

function FieldInput({ field, id }: { field: Field; id: string }) {
  const { name, type, required, multiple, help, choices, initial } = field;
  const shared = { id, title: words(name) + (required ? "" : " (Optional)"), info: help || undefined };
  if (type === "checkbox") return <Form.Checkbox id={id} label={help || words(name)} title={words(name)} />;
  if (type === "file") {
    return <Form.FilePicker {...shared} canChooseDirectories allowMultipleSelection={multiple} />;
  }
  if (type === "choice") {
    return (
      <Form.Dropdown {...shared} defaultValue={initial ?? (required ? choices[0].value : "")}>
        {!required && !initial && <Form.Dropdown.Item value="" title="Not Set" />}
        {choices.map(({ value, title }) => (
          <Form.Dropdown.Item key={value} value={value} title={title} />
        ))}
      </Form.Dropdown>
    );
  }
  if (multiple) return <Form.TextArea {...shared} placeholder="One per line" />;
  return <Form.TextField {...shared} placeholder={`Enter ${words(name).toLowerCase()}`} defaultValue={initial} />;
}

function CommandForm({ command, instance }: { command: Command; instance?: Instance }) {
  const run = useRun(command, instance);
  return (
    <Form
      navigationTitle={titleOf(command)}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={titleOf(command)} icon={Icon.Terminal} onSubmit={run} />
        </ActionPanel>
      }
    >
      <Form.Description text={command.about} />
      {command.fields.map((field, i) => (
        <FieldInput key={i} id={`field-${i}`} field={field} />
      ))}
    </Form>
  );
}

function CommandItem({ command, instance }: { command: Command; instance?: Instance }) {
  const run = useRun(command, instance);
  const typed = ["oneclient", ...command.path].join(" ");
  const icon = isRisky(command) ? Icon.ExclamationMark : Icon.Terminal;
  return (
    <List.Item
      icon={icon}
      title={titleOf(command)}
      subtitle={command.about}
      keywords={[...command.path, ...friendly(command.about).split(/\W+/)]}
      actions={
        <ActionPanel>
          {command.fields.length ? (
            <Action.Push
              title="Fill in and Run…"
              icon={icon}
              target={<CommandForm command={command} instance={instance} />}
            />
          ) : (
            <Action title="Run" icon={icon} onAction={() => run()} />
          )}
          <Action.CopyToClipboard title="Copy Command" content={typed} />
        </ActionPanel>
      }
    />
  );
}

export function MoreCommands({ instance }: { instance?: Instance }) {
  const { data, error, isLoading, revalidate } = usePromise(getCommands, [], { onError: () => {} });
  const list = (own: boolean) =>
    data
      ?.filter(({ path }) => (path[0] === "cluster") === own)
      .map((command) => <CommandItem key={command.path.join(" ")} command={command} instance={instance} />);
  return (
    <List isLoading={isLoading} navigationTitle={instance?.name} searchBarPlaceholder="Search commands">
      {error && <OneClientError error={error} retry={revalidate} />}
      {instance && <List.Section title={instance.name}>{list(true)}</List.Section>}
      <List.Section title="OneClient">{list(false)}</List.Section>
    </List>
  );
}
