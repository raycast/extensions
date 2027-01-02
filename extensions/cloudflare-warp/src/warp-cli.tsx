import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  confirmAlert,
  Detail,
  Form,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useState } from "react";
import { showFailureToast, usePromise } from "@raycast/utils";
import { LoadError } from "./load-error";
import { cliPath, runCli } from "./lib";
import { argumentsFrom, subcommands } from "./parse";

function Output({ title, text }: { title: string; text: string }) {
  const fence = "`".repeat(Math.max(3, ...(text.match(/`+/g) ?? []).map((match) => match.length + 1)));
  return (
    <Detail
      navigationTitle={title}
      markdown={fence + "\n" + text + "\n" + fence}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Output" content={text} />
        </ActionPanel>
      }
    />
  );
}

function Run({ path, help }: { path: string[]; help: string }) {
  const [busy, setBusy] = useState(false);
  const { push } = useNavigation();
  const title = ["warp-cli", ...path].join(" ");
  type Values = { args: string; flags: string };
  async function submit({ args, flags }: Values, copy = false) {
    if (busy) return;
    setBusy(true);
    try {
      const argv = [...argumentsFrom(flags), ...path, ...argumentsFrom(args)];
      if (copy) {
        const command = [cliPath, ...argv]
          .map((value) => "'" + value.replaceAll("'", String.raw`'\''`) + "'")
          .join(" ");
        await Clipboard.copy(command);
        await showToast({ style: Toast.Style.Success, title: "Copied command for Terminal" });
        return;
      }
      if (argv.length === 0) argv.push("--help");
      if (
        !(await confirmAlert({
          title: `Run ${title}?`,
          message:
            "Review the arguments before continuing. This command may change your connection, settings, or registration.\n\n" +
            JSON.stringify(argv),
          primaryAction: { title: "Run Command", style: Alert.ActionStyle.Destructive },
        }))
      )
        return;
      const text = (await runCli(argv, 120_000)) || "Command completed.";
      push(<Output title={title} text={text} />);
    } catch (error) {
      await showFailureToast(error, { title: "Cannot run command" });
    } finally {
      setBusy(false);
    }
  }
  return (
    <Form
      navigationTitle={title}
      isLoading={busy}
      enableDrafts={false}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Review Command" onSubmit={(values: Values) => submit(values)} />
          <Action.Push title="View Full Help" target={<Output title={title} text={help} />} />
          <Action.SubmitForm title="Copy Command for Terminal" onSubmit={(values: Values) => submit(values, true)} />
        </ActionPanel>
      }
    >
      <Form.Description title="Command" text={title} />
      <Form.TextField
        id="args"
        title={path.length > 0 ? "Arguments" : "Command and Arguments"}
        placeholder={path.length > 0 ? "Quote values containing spaces" : "e.g. tunnel protocol set MASQUE"}
      />
      <Form.TextField id="flags" title="Global Options" placeholder="e.g. --json" />
      <Form.Description text="Runs without a shell for up to two minutes. Use Terminal for interactive or streaming commands." />
      <Form.Separator />
      <Form.Description title="Help" text={help} />
    </Form>
  );
}

const root: string[] = [];
function Commands({ path }: { path: string[] }) {
  const title = ["warp-cli", ...path].join(" ");
  const {
    data: help,
    error,
    revalidate,
    isLoading,
  } = usePromise(runCli, [[...path, "--help"]], {
    failureToastOptions: { title: "Cannot read warp-cli help" },
  });
  if (error) return <LoadError title="Cannot read warp-cli help" error={error} retry={revalidate} />;
  if (isLoading || help === undefined) return <List isLoading />;
  const children = subcommands(help);
  if (children.length === 0) return <Run path={path} help={help} />;
  return (
    <List navigationTitle={path.length > 0 ? title : undefined} searchBarPlaceholder={`Search ${title} commands…`}>
      <List.Section title={title}>
        {children.map(({ name, description }) => (
          <List.Item
            key={name}
            title={name}
            subtitle={description}
            keywords={description.split(" ")}
            icon={Icon.Terminal}
            actions={
              <ActionPanel>
                <Action.Push title="Open Command" target={<Commands path={[...path, name]} />} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Advanced">
        <List.Item
          title={path.length > 0 ? `Run ${title}` : "Run Custom Command"}
          icon={Icon.Terminal}
          actions={
            <ActionPanel>
              <Action.Push title="Enter Arguments" target={<Run path={path} help={help} />} />
            </ActionPanel>
          }
        />
        <List.Item
          title="View Full Help"
          icon={Icon.Book}
          actions={
            <ActionPanel>
              <Action.Push title="Show Help" target={<Output title={title} text={help} />} />
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}

export default function Browser() {
  return <Commands path={root} />;
}
