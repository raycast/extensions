import {
  Action,
  ActionPanel,
  Alert,
  Detail,
  Form,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise, useForm, withAccessToken } from "@raycast/utils";

import { CorsairSection } from "./components/actions";
import { connectApp } from "./components/app-actions";
import { CreateRoutineForm } from "./create-routine";
import { appName, hubLinks } from "./lib/apps";
import {
  answerRoutine,
  changeRoutine,
  listRoutines,
  routineRuns,
  runDetail,
  type Routine,
  type RoutineRun,
} from "./lib/corsair";
import { fullDate, relativeTime, showError, toDate } from "./lib/format";
import { corsairAuth } from "./lib/oauth";
import { isBuild, routineHandle, routineIcon, routineStatus, routineTitle, routineWhen, runIcon } from "./lib/routines";
import { shortcut } from "./lib/shortcuts";
import { ErrorEmptyView, errorMarkdown } from "./components/ErrorView";

function RunDetail({ run }: { run: RoutineRun }) {
  const { data, isLoading, error } = useCachedPromise(runDetail, [run.id], {
    failureToastOptions: { title: "Couldn't open the run" },
  });
  const markdown = [
    `# Run ${run.id}`,
    run.error ? `> ${run.error}` : "",
    data ? `\`\`\`json\n${JSON.stringify(data, null, 2)}\n\`\`\`` : error ? errorMarkdown(error) : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle="Run"
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Status" text={run.status ?? "unknown"} icon={runIcon(run)} />
          {fullDate(run.createdAt) && <Detail.Metadata.Label title="Started" text={fullDate(run.createdAt)} />}
          {run.triggerType && <Detail.Metadata.Label title="Started by" text={run.triggerType} />}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Run ID" content={run.id} />
          {data && <Action.CopyToClipboard title="Copy Run as JSON" content={JSON.stringify(data, null, 2)} />}
        </ActionPanel>
      }
    />
  );
}

function RunsList({ routine }: { routine: Routine }) {
  const { data, isLoading, error, revalidate } = useCachedPromise(routineRuns, [routineHandle(routine)], {
    keepPreviousData: true,
    failureToastOptions: { title: "Couldn't load runs" },
  });
  return (
    <List isLoading={isLoading} navigationTitle={routineTitle(routine)} searchBarPlaceholder="Filter runs">
      {error && !data ? (
        <ErrorEmptyView error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView icon={Icon.Clock} title="No runs yet" description="Runs show here once the routine fires." />
      )}
      {(data ?? []).map((run) => (
        <List.Item
          key={run.id}
          icon={runIcon(run)}
          title={run.status ? run.status[0].toUpperCase() + run.status.slice(1) : "Run"}
          subtitle={run.error ?? run.triggerType}
          accessories={[{ date: toDate(run.createdAt), tooltip: fullDate(run.createdAt) }]}
          actions={
            <ActionPanel>
              <Action.Push title="Show Run" icon={Icon.Eye} target={<RunDetail run={run} />} />
              <Action.CopyToClipboard title="Copy Run ID" content={run.id} />
              <CorsairSection onRefresh={revalidate} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function AnswerForm({ routine, onDone }: { routine: Routine; onDone: () => void }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ answer: string }>({
    validation: { answer: (v) => (v?.trim() ? undefined : "Type your answer") },
    async onSubmit({ answer }) {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Sending your answer" });
      try {
        const reply = await answerRoutine(routine.id, answer.trim());
        toast.style = Toast.Style.Success;
        toast.title = "Corsair is building it";
        toast.message = typeof reply.message === "string" ? reply.message : undefined;
        onDone();
        pop();
      } catch (err) {
        toast.hide();
        await showError(err, "Couldn't send the answer");
      }
    },
  });
  return (
    <Form
      navigationTitle="Answer"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Answer" icon={Icon.Message} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Corsair asks" text={routine.question ?? ""} />
      <Form.TextArea title="Answer" placeholder="Your answer" {...itemProps.answer} />
    </Form>
  );
}

function SearchRoutines() {
  const { data, isLoading, error, mutate, revalidate } = useCachedPromise(listRoutines, [], {
    keepPreviousData: true,
    failureToastOptions: { title: "Couldn't load your routines" },
  });

  async function change(routine: Routine, action: "pause" | "resume" | "remove") {
    if (action === "remove") {
      const ok = await confirmAlert({
        title: `Remove "${routineTitle(routine)}"?`,
        message: "It stops running, and its runs stay in Corsair.",
        primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
      });
      if (!ok) return;
    }
    const verb = { pause: "Pausing", resume: "Resuming", remove: "Removing" }[action];
    const toast = await showToast({ style: Toast.Style.Animated, title: `${verb} routine` });
    try {
      await mutate(changeRoutine(routineHandle(routine), action), {
        optimisticUpdate: (list) =>
          action === "remove"
            ? (list ?? []).filter((r) => r.id !== routine.id)
            : (list ?? []).map((r) =>
                r.id === routine.id ? { ...r, status: action === "pause" ? "paused" : "live" } : r,
              ),
        shouldRevalidateAfter: true,
      });
      toast.style = Toast.Style.Success;
      toast.title = { pause: "Paused", resume: "Resumed", remove: "Removed" }[action];
    } catch (err) {
      toast.hide();
      await showError(err, `Couldn't ${action} it`);
    }
  }

  const routines = data ?? [];
  const builds = routines.filter(isBuild).filter((r) => r.status !== "succeeded");
  const live = routines.filter((r) => !isBuild(r));

  const row = (routine: Routine) => {
    const status = routineStatus(routine);
    const build = isBuild(routine);
    return (
      <List.Item
        key={routine.id}
        icon={routineIcon(routine)}
        title={routineTitle(routine)}
        subtitle={routineWhen(routine)}
        accessories={[
          { tag: { value: status.value, color: status.color }, tooltip: routine.suspended_reason ?? undefined },
          ...(routine.created
            ? [{ text: relativeTime(routine.created), tooltip: `Created ${fullDate(routine.created)}` }]
            : []),
        ]}
        actions={
          <ActionPanel>
            {build && routine.question && (
              <Action.Push
                title="Answer"
                icon={Icon.Message}
                target={<AnswerForm routine={routine} onDone={revalidate} />}
              />
            )}
            {build &&
              routine.needs?.map((app) => (
                <Action
                  key={app}
                  title={`Connect ${appName(app)}`}
                  icon={Icon.Plug}
                  onAction={() => connectApp(app, revalidate)}
                />
              ))}
            {!build && <Action.Push title="Show Runs" icon={Icon.List} target={<RunsList routine={routine} />} />}
            {!build && routine.status === "paused" && (
              <Action title="Resume" icon={Icon.Play} onAction={() => change(routine, "resume")} />
            )}
            {!build && routine.status !== "paused" && (
              <Action
                title="Pause"
                icon={Icon.Pause}
                shortcut={shortcut(["cmd", "shift"], "p")}
                onAction={() => change(routine, "pause")}
              />
            )}
            <Action.Push
              title="Create Routine"
              icon={Icon.Plus}
              shortcut={Keyboard.Shortcut.Common.New}
              target={<CreateRoutineForm onCreated={revalidate} />}
            />
            {!build && (
              <Action
                title="Remove Routine"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() => change(routine, "remove")}
              />
            )}
            <ActionPanel.Section>
              <Action.OpenInBrowser title="Open in Corsair" url={hubLinks.routines} />
              <Action.CopyToClipboard title="Copy Routine ID" content={routineHandle(routine)} />
            </ActionPanel.Section>
            <CorsairSection onRefresh={revalidate} />
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter your routines">
      {error && !data ? (
        <ErrorEmptyView error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView
          icon={Icon.Repeat}
          title="No routines yet"
          description="Describe one, like 'Every Monday at 9am, post open PRs in #eng'."
          actions={
            <ActionPanel>
              <Action.Push
                title="Create Routine"
                icon={Icon.Plus}
                target={<CreateRoutineForm onCreated={revalidate} />}
              />
              <CorsairSection onRefresh={revalidate} />
            </ActionPanel>
          }
        />
      )}
      <List.Section title="Being Built" subtitle={builds.length ? String(builds.length) : undefined}>
        {builds.map(row)}
      </List.Section>
      <List.Section title="Routines" subtitle={live.length ? String(live.length) : undefined}>
        {live.map(row)}
      </List.Section>
    </List>
  );
}

export default withAccessToken(corsairAuth)(SearchRoutines);
