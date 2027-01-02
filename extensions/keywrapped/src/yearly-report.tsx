import { Action, ActionPanel, Icon, List, open, showToast, Toast } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { existsSync } from "fs";
import { keepCounting } from "./lib/counter";
import { loadYears } from "./lib/data";
import { full } from "./lib/keys";
import { makeReport, reportPath } from "./lib/report";
import { SetupAction, setupMessage } from "./lib/setup";

export default function YearlyReport() {
  const { data, isLoading, error, revalidate } = usePromise(loadYears);
  const { data: status, isLoading: isChecking, revalidate: recheck } = usePromise(keepCounting);
  const setup = setupMessage(status);
  const now = String(new Date().getFullYear());

  async function make(year: string) {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Creating your ${year} report` });
    try {
      const pdf = await makeReport(year);
      toast.style = Toast.Style.Success;
      toast.title = `Your ${year} report is ready`;
      revalidate();
      await open(pdf);
    } catch (e) {
      await showFailureToast(e, { title: "Couldn't create the report" });
    }
  }

  const refresh = () => {
    recheck();
    revalidate();
  };

  return (
    <List isLoading={isLoading || isChecking} searchBarPlaceholder="Find a year">
      <List.EmptyView
        icon={Icon.Document}
        title={error ? "Couldn't read your counts" : (setup?.title ?? "Nothing counted yet")}
        description={error?.message ?? setup?.description ?? "Type for a minute, then come back."}
        actions={
          (error || setup) && (
            <ActionPanel>
              {error && <Action title="Retry" icon={Icon.ArrowClockwise} onAction={refresh} />}
              <SetupAction status={status} onDone={refresh} />
            </ActionPanel>
          )
        }
      />
      {data?.map(({ year, n, days }) => {
        const pdf = reportPath(year);
        const ready = existsSync(pdf);
        const create = (
          <Action
            key="create"
            title={ready ? "Create Again and Open" : "Create and Open PDF"}
            icon={Icon.Document}
            onAction={() => make(year)}
          />
        );
        const view = ready
          ? [<Action.Open key="open" title="Open PDF" target={pdf} />, <Action.ShowInFinder key="show" path={pdf} />]
          : [];
        return (
          <List.Item
            key={year}
            icon={Icon.Calendar}
            title={year}
            subtitle={year === now ? "so far" : undefined}
            accessories={[
              { text: `${full(n)} presses` },
              { text: `${days} ${days === 1 ? "day" : "days"}` },
              ...(ready ? [{ tag: "PDF" }] : []),
            ]}
            // This year's numbers keep changing, so a fresh PDF comes first there.
            actions={<ActionPanel>{year === now ? [create, ...view] : [...view, create]}</ActionPanel>}
          />
        );
      })}
    </List>
  );
}
