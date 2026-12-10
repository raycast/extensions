import { Action, ActionPanel, Detail, type LaunchProps } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { webAddress } from "./address";
import { orbCli } from "./cli";

const shown = 50_000;

async function dump(text: string) {
  const url = webAddress(text);
  if (!url) throw new Error("Give an http or https address");
  const { stdout } = await promisify(execFile)(await orbCli(), ["--headless", "--dump-dom", url], {
    timeout: 60_000,
    maxBuffer: 64 << 20,
  });
  return stdout;
}

export default function Command(props: LaunchProps<{ arguments: Arguments.DumpDom }>) {
  const { data, error, isLoading } = usePromise(dump, [props.arguments.url]);
  const body = error
    ? `**${error.message}**`
    : data === undefined
      ? ""
      : `${data.length > shown ? `Showing the first ${shown} of ${data.length} characters; Copy DOM copies all of it.\n\n` : ""}\`\`\`html\n${data.slice(0, shown).replaceAll("```", "`​``")}\n\`\`\``;
  return (
    <Detail
      isLoading={isLoading}
      markdown={body}
      actions={<ActionPanel>{data ? <Action.CopyToClipboard title="Copy DOM" content={data} /> : null}</ActionPanel>}
    />
  );
}
