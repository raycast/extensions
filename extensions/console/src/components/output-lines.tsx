import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { useEffect, useMemo, useState } from "react";
import { type LineLevel, lineLevel } from "../lib/commands.ts";
import { type Job, type JobState, readOutput, readState } from "../lib/jobs.ts";
import { JOBS_FOLDER } from "../use-jobs.ts";

export const STATUS = {
  running: { source: Icon.CircleProgress50, tintColor: Color.Blue },
  done: { source: Icon.CheckCircle, tintColor: Color.Green },
  failed: { source: Icon.XMarkCircle, tintColor: Color.Red },
  stopped: { source: Icon.Stop, tintColor: Color.SecondaryText },
};

const LEVELS: Record<LineLevel, { source: Icon; tintColor: Color }> = {
  error: { source: Icon.XMarkCircle, tintColor: Color.Red },
  warning: { source: Icon.Warning, tintColor: Color.Yellow },
  success: { source: Icon.CheckCircle, tintColor: Color.Green },
  plain: { source: Icon.Minus, tintColor: Color.SecondaryText },
};

const MAX_LINES = 500;

/** The output as a list: one colored, searchable line per row. */
export function OutputLines({ job }: { job: JobState }) {
  const [state, setState] = useState<{ job: Job & Pick<JobState, "status">; text: string }>(() => ({
    job,
    text: readOutput(JOBS_FOLDER, job.id).text,
  }));
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState("all");
  const isRunning = state.job.status === "running";

  useEffect(() => {
    if (!isRunning) return;
    const timer = setInterval(async () => {
      const next = await readState(JOBS_FOLDER, job);
      setState({ job: next, text: readOutput(JOBS_FOLDER, job.id).text });
    }, 500);
    return () => clearInterval(timer);
  }, [isRunning, job]);

  const lines = useMemo(
    () =>
      state.text
        .split("\n")
        .flatMap((text, i) => (text.trim() ? [{ number: i + 1, text, level: lineLevel(text) }] : [])),
    [state.text],
  );
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = lines.filter(
    (line) =>
      (level === "all" || line.level === level) && words.every((word) => line.text.toLowerCase().includes(word)),
  );
  const matchedText = matches.map(({ text }) => text).join("\n");

  return (
    <List
      isLoading={isRunning}
      navigationTitle="Browse Output"
      filtering={false}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search this output"
      searchBarAccessory={
        <List.Dropdown tooltip="Show" onChange={setLevel}>
          <List.Dropdown.Item title="All Lines" value="all" />
          <List.Dropdown.Item title="Errors" value="error" icon={LEVELS.error} />
          <List.Dropdown.Item title="Warnings" value="warning" icon={LEVELS.warning} />
          <List.Dropdown.Item title="Successes" value="success" icon={LEVELS.success} />
        </List.Dropdown>
      }
    >
      <List.Section title={job.command} subtitle={`${matches.length} lines`}>
        {matches.slice(-MAX_LINES).map((line) => (
          <List.Item
            key={line.number}
            icon={LEVELS[line.level]}
            title={{ value: line.text.trim(), tooltip: line.text }}
            accessories={[{ text: String(line.number) }]}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy Line" content={line.text.trim()} />
                <Action.CopyToClipboard
                  title="Copy All Shown Lines"
                  content={matchedText}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.EmptyView icon={Icon.Text} title={isRunning ? "Waiting for Output" : "No Matching Lines"} />
    </List>
  );
}
