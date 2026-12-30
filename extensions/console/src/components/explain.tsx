import { Action, ActionPanel, Detail } from "@raycast/api";
import { useAI } from "@raycast/utils";
import { codeBlock } from "../lib/commands.ts";
import type { JobState } from "../lib/jobs.ts";

export function Explain({ job, output }: { job: JobState; output: string }) {
  const { data, isLoading } = useAI(
    [
      "Explain briefly why this shell command on macOS gave this result, and how to fix it if it failed.",
      "Answer in Markdown. Put commands to run in code blocks.",
      `Command:\n${codeBlock(job.command)}`,
      `Exit code: ${job.exitCode ?? "unknown"}`,
      `End of the output:\n${codeBlock(output.slice(-6000))}`,
    ].join("\n\n"),
    { creativity: "low" },
  );
  return (
    <Detail
      navigationTitle="Explain with AI"
      isLoading={isLoading}
      markdown={data}
      actions={<ActionPanel>{data && <Action.CopyToClipboard title="Copy Answer" content={data} />}</ActionPanel>}
    />
  );
}
