import { Action, ActionPanel, Color, Detail, Icon, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { errorFrom, remctl, resolveRemctl, runRemctl } from "./lib/remctl";
import { withRemctl } from "./components/SetupScreen";

type Check = { name: string; status: string; detail?: string; fix?: string | null };
type Doctor = {
  ok: boolean;
  warnings: number;
  failures: number;
  checks: Check[];
  access?: { effective?: { ready?: boolean } };
};
type Stats = {
  total: number;
  active: number;
  completed: number;
  overdue: number;
  flagged: number;
  urgent: number;
  lists: number;
  sections: number;
};

const mark = (status: string) => (status === "ok" ? "✅" : status === "warn" || status === "warning" ? "⚠️" : "❌");

/** `remctl doctor` and `remctl stats`, with the interpreter this extension uses. */
function Command() {
  const doctor = useCachedPromise(
    async () => {
      // doctor exits 1 when a check fails, but its report is what this screen is for.
      const result = await runRemctl(["doctor", "--for-agent"]);
      const report = result.json as Doctor | undefined;
      if (report && Array.isArray(report.checks)) return report;
      throw errorFrom(result);
    },
    [],
    { keepPreviousData: true },
  );
  const stats = useCachedPromise(() => remctl<Stats>(["stats"]), [], { keepPreviousData: true });
  const version = useCachedPromise(async () => {
    const result = await runRemctl(["--version"]);
    return result.stdout.trim() || result.stderr.trim();
  }, []);
  const checks = doctor.data?.checks ?? [];
  const markdown = [
    `## ${doctor.data ? (doctor.data.access?.effective?.ready ? "RemCTL is ready" : "RemCTL needs attention") : "Checking RemCTL…"}`,
    "",
    ...checks.map(
      (check) =>
        `${mark(check.status)} **${check.name}** — ${check.detail ?? ""}${check.fix ? `  \n   _Fix:_ ${check.fix}` : ""}`,
    ),
  ].join("\n\n");
  const s = stats.data;
  let paths: { python: string; script: string } | undefined;
  try {
    paths = resolveRemctl();
  } catch {
    paths = undefined;
  }
  return (
    <Detail
      isLoading={doctor.isLoading || stats.isLoading}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Version" text={version.data ?? "…"} />
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item
              text={doctor.data?.access?.effective?.ready ? "Ready" : "Not ready"}
              color={doctor.data?.access?.effective?.ready ? Color.Green : Color.Red}
            />
            {doctor.data?.warnings ? (
              <Detail.Metadata.TagList.Item text={`${doctor.data.warnings} warnings`} color={Color.Orange} />
            ) : null}
          </Detail.Metadata.TagList>
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Active" text={s ? String(s.active) : "…"} icon={Icon.Circle} />
          <Detail.Metadata.Label
            title="Overdue"
            text={s ? String(s.overdue) : "…"}
            icon={{ source: Icon.Clock, tintColor: Color.Red }}
          />
          <Detail.Metadata.Label
            title="Flagged"
            text={s ? String(s.flagged) : "…"}
            icon={{ source: Icon.Flag, tintColor: Color.Orange }}
          />
          <Detail.Metadata.Label
            title="Urgent"
            text={s ? String(s.urgent) : "…"}
            icon={{ source: Icon.Alarm, tintColor: Color.Red }}
          />
          <Detail.Metadata.Label title="Completed" text={s ? String(s.completed) : "…"} icon={Icon.CheckCircle} />
          <Detail.Metadata.Label
            title="Lists"
            text={s ? `${s.lists} lists, ${s.sections} sections` : "…"}
            icon={Icon.List}
          />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="remctl" text={paths?.script ?? "Not found"} />
          <Detail.Metadata.Label title="Python" text={paths?.python ?? "Not found"} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action
            title="Run Again"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={() => {
              doctor.revalidate();
              stats.revalidate();
            }}
          />
          <Action.CopyToClipboard title="Copy Report" content={markdown} shortcut={Keyboard.Shortcut.Common.Copy} />
        </ActionPanel>
      }
    />
  );
}

export default withRemctl(Command, { probe: false });
