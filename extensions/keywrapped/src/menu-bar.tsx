import { Icon, launchCommand, LaunchType, MenuBarExtra, open, showHUD } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { existsSync } from "fs";
import { keepCounting } from "./lib/counter";
import { load, loadYears } from "./lib/data";
import { full, keyName, short, total } from "./lib/keys";
import { makeReport, reportPath } from "./lib/report";
import { SETTINGS } from "./lib/setup";

async function go(name: string) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch {
    await showHUD("Couldn't open this. Check that the command is enabled in Raycast Settings.");
  }
}

async function lastYearsReport(year: string) {
  try {
    await open(await makeReport(year));
  } catch (e) {
    await showHUD(`Couldn't create the report: ${e instanceof Error ? e.message : e}`);
  }
}

export default function KeysToday() {
  const { data: today, isLoading: a } = usePromise(() => load("today"));
  const { data: years, isLoading: b } = usePromise(loadYears);
  const { data: status, isLoading: c } = usePromise(keepCounting); // also starts it after a login
  const state = status?.state ?? "ok";
  const n = total(today?.counts ?? {});
  const top = Object.entries(today?.counts ?? {})
    .sort((x, y) => y[1] - x[1])
    .slice(0, 5);

  const now = new Date();
  const year = String(now.getFullYear());
  const last = String(now.getFullYear() - 1);
  const reportDue = years?.some((y) => y.year === last) && !existsSync(reportPath(last));

  return (
    <MenuBarExtra
      icon={state === "ok" ? Icon.Keyboard : Icon.ExclamationMark}
      title={today && state !== "off" ? short(n) : undefined}
      tooltip={`${full(n)} keys today`}
      isLoading={a || b || c}
    >
      {reportDue && (
        <MenuBarExtra.Item
          title={`See Your ${last} in Keys`}
          icon={Icon.Stars}
          onAction={() => lastYearsReport(last)}
        />
      )}
      {state === "needs-permission" && (
        <MenuBarExtra.Item title="Allow Input Monitoring" icon={Icon.Gear} onAction={() => open(SETTINGS)} />
      )}
      {(state === "off" || state === "problem") && (
        <MenuBarExtra.Item
          title={state === "off" ? "Start Counting" : "The Counter Isn't Running"}
          icon={Icon.Play}
          onAction={() => go("heat-map")}
        />
      )}
      <MenuBarExtra.Section title="Most Pressed Today">
        {top.map(([k, c]) => (
          <MenuBarExtra.Item key={k} title={keyName(k)} subtitle={full(c)} onAction={() => go("top-keys")} />
        ))}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section title="Totals">
        <MenuBarExtra.Item title="Today" subtitle={full(n)} onAction={() => go("heat-map")} />
        <MenuBarExtra.Item
          title="This Year"
          subtitle={full(years?.find((y) => y.year === year)?.n ?? 0)}
          onAction={() => go("yearly-report")}
        />
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Open Heat Map" icon={Icon.Keyboard} onAction={() => go("heat-map")} />
        <MenuBarExtra.Item title="Yearly Report" icon={Icon.Document} onAction={() => go("yearly-report")} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
