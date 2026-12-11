import { Action, ActionPanel, Color, Icon, Toast, Widget, showToast } from "@raycast/api";
import { freeAgentWebUrl, launch, safeAction, useFreeAgentWidget } from "../hooks/useFreeAgentWidget";
import { provider } from "../oauth";
import {
  createTimeslip,
  fetchTimeslipsFiltered,
  getCompanyInfo,
  getCurrentUser,
  startTimer,
  stopTimer,
} from "../services/freeagent";
import { extractIdFromUrl, formatDateForAPI } from "../utils/formatting";
import { RecentTask, recentTasks } from "../utils/widgets";

const RECENT_DAYS = 14;

async function loadTimer(token: string) {
  const user = await getCurrentUser(token);
  const fromDate = formatDateForAPI(new Date(Date.now() - RECENT_DAYS * 86_400_000));
  const [company, running, recent] = await Promise.all([
    getCompanyInfo(token),
    fetchTimeslipsFiltered(token, { view: "running", user: user.url, nested: true }),
    fetchTimeslipsFiltered(token, { user: user.url, fromDate, nested: true }),
  ]);

  const slip = running.find((timeslip) => timeslip.timer?.running);
  return {
    subdomain: company.subdomain,
    userUrl: user.url,
    running:
      slip?.timer && typeof slip.task !== "string" && typeof slip.project !== "string"
        ? {
            timeslipUrl: slip.url,
            task: slip.task.name,
            project: slip.project.name,
            client: slip.project.contact_name,
            // FreeAgent backdates start_from by the hours already logged, so this matches its own timer.
            startedAt: Date.parse(slip.timer.start_from),
          }
        : undefined,
    recent: recentTasks(recent),
  };
}

export default function Timer() {
  const { data, isLoading, emptyState, setupAction, reloadAction, reload } = useFreeAgentWidget("timer", loadTimer);
  const running = data?.running;

  const start = (task: RecentTask) =>
    safeAction("Couldn't start the timer", async () => {
      if (!data) return;
      const token = await provider.authorize();
      const today = formatDateForAPI(new Date());
      // Resume today's timeslip for the task, as FreeAgent does, rather than adding a second one.
      const timeslipUrl =
        task.latest.datedOn === today
          ? task.latest.url
          : (
              await createTimeslip(token, {
                task: task.taskUrl,
                project: task.projectUrl,
                user: data.userUrl,
                dated_on: today,
                hours: 0,
              })
            ).url;
      await startTimer(token, extractIdFromUrl(timeslipUrl));
      reload();
    });

  const stop = safeAction("Couldn't stop the timer", async () => {
    if (!running) return;
    const timeslip = await stopTimer(await provider.authorize(), extractIdFromUrl(running.timeslipUrl));
    await showToast({
      style: Toast.Style.Success,
      title: "Timer stopped",
      message:
        Number(timeslip?.hours) > 0 ? `${Number(Number(timeslip.hours).toFixed(2))}h on ${running.task}` : running.task,
    });
    reload();
  });

  const recent = data?.recent ?? [];
  const startMenu =
    recent.length > 0 ? (
      <ActionPanel.Submenu title="Start Timer" icon={Icon.Play}>
        {recent.map((task) => (
          <Action
            key={task.taskUrl}
            title={`${task.taskName} · ${task.projectName}`}
            icon={Icon.Play}
            onAction={start(task)}
          />
        ))}
      </ActionPanel.Submenu>
    ) : (
      <Action title="Create Timeslip" icon={Icon.Plus} onAction={() => launch("create-timeslip")} />
    );

  return (
    <Widget.Timer
      isLoading={isLoading}
      title={running?.task ?? "Timer"}
      subtitle={running ? `${running.project} · ${running.client}` : undefined}
      startedAt={running?.startedAt}
      color={Color.Green}
      actions={
        <ActionPanel>
          {setupAction}
          {data && (running ? <Action title="Stop Timer" icon={Icon.Stop} onAction={stop} /> : startMenu)}
          {data && <Action.OpenInBrowser title="Open Timesheet" url={freeAgentWebUrl(data.subdomain, "/timeslips")} />}
          {reloadAction}
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        {...(emptyState ?? {
          title: "No timer running",
          subtitle: recent.length > 0 ? "Start one from a recent task" : "Log some time to start a timer",
        })}
      />
    </Widget.Timer>
  );
}
