import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Detail,
  environment,
  Icon,
  LaunchProps,
  List,
  open,
  showHUD,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useRef } from "react";
import { control, getTalk, talks } from "./api";
import { current, escapeText, groups, Talk } from "./model";
import { attempt, change, ErrorView, QR } from "./shared";
import { Poll, Questions } from "./polls";
import { Audience, Feedback } from "./results";
import CreateTalk from "./create-talk";

const commands: Record<string, string> = {
  "current-talk": "Current Talk",
  "copy-audience-link": "Copy Audience Link",
  "copy-feedback-link": "Copy Feedback Link",
  "show-qr": "Show QR Code",
  "open-dashboard": "Open Dashboard",
  "start-talk": "Start Talk",
  "end-talk": "End Talk",
  "toggle-demo": "Toggle Demo Mode",
  questions: "Browse Questions",
  audience: "Audience Questions",
  "quick-poll": "Create Quick Poll",
  feedback: "Feedback Inbox",
  "generate-poll": "Generate Poll from Selection",
};
const dashboard = (t: Talk) => `${t.urls.admin}/dashboard`;
function update(t: Talk, action: string, title: string, refresh: () => unknown) {
  const warning =
    action === "enable_demo" || (t.demo_mode && action === "run")
      ? "\nDemo mode: responses will not be saved."
      : action === "finish"
        ? "\nThis ends participation for everyone."
        : "";
  return change(`${title}?`, t.title + warning, () => control(t, action), refresh);
}
function Actions({
  t,
  refresh,
  primary,
}: {
  t: Talk;
  refresh: () => unknown;
  primary?: { title: string; run: () => void };
}) {
  const toggle = t.demo_mode ? "Disable Demo Mode" : "Enable Demo Mode";
  return (
    <ActionPanel>
      {primary && <Action icon={Icon.ArrowRight} title={primary.title} onAction={primary.run} />}
      <Action.OpenInBrowser title="Open Dashboard" url={dashboard(t)} />
      <Action.CopyToClipboard
        title="Copy Audience Link"
        content={t.urls.tiny_overview}
        shortcut={{ modifiers: ["cmd"], key: "c" }}
      />
      <Action.CopyToClipboard
        title="Copy Feedback Link"
        content={t.urls.tiny_feedback}
        shortcut={Keyboard.Shortcut.Common.Copy}
      />
      <Action.Push
        icon={Icon.Image}
        title="Show QR Code"
        target={<QR talk={t} />}
        shortcut={{ modifiers: ["cmd", "opt"], key: "q" }}
      />
      {t.deck_url && /^https?:\/\//i.test(t.deck_url) && (
        <Action.OpenInBrowser title="Open Slides" url={t.deck_url} shortcut={Keyboard.Shortcut.Common.Open} />
      )}
      <ActionPanel.Section title="Presentation">
        {t.state === "running" ? (
          <Action
            icon={Icon.Stop}
            title="End Talk"
            onAction={() => update(t, "finish", "End Talk", refresh)}
          />
        ) : (
          <Action
            icon={Icon.Play}
            title="Start Talk"
            shortcut={{ modifiers: ["cmd", "opt"], key: "s" }}
            onAction={() => update(t, "run", "Start Talk", refresh)}
          />
        )}
        <Action
          icon={Icon.Switch}
          title={toggle}
          onAction={() => update(t, t.demo_mode ? "disable_demo" : "enable_demo", toggle, refresh)}
        />
        {(["audience_questions", "feedback", "live_reactions"] as const).map((feature) => {
          const enabled = t[`${feature}_enabled`];
          const title = `${enabled ? "Disable" : "Enable"} ${feature.replaceAll("_", " ")}`;
          return (
            <Action
              key={feature}
              icon={Icon.Switch}
              title={title}
              onAction={() => update(t, `${enabled ? "disable" : "enable"}_${feature}`, title, refresh)}
            />
          );
        })}
      </ActionPanel.Section>
      <ActionPanel.Section title="Audience">
        <Action.Push
          icon={Icon.SpeechBubble}
          title="Audience Questions"
          target={<Audience talk={t} />}
          shortcut={{ modifiers: ["cmd"], key: "j" }}
        />
        <Action.Push icon={Icon.List} title="Browse Questions" target={<Questions talk={t} />} />
        <Action.Push icon={Icon.BarChart} title="Create Quick Poll" target={<Poll talk={t} />} />
        <Action.Push icon={Icon.Heart} title="Feedback Inbox" target={<Feedback talk={t} />} />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.OpenInBrowser title="Edit Talk" url={t.urls.admin} />
        <Action.Push icon={Icon.Plus} title="Create Talk" target={<CreateTalk />} />
        <Action
          icon={Icon.TwoArrowsClockwise}
          title="Refresh"
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={() => {
            refresh();
          }}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}
function SelectedTalk({ id, refreshList }: { id: number; refreshList: () => unknown }) {
  const { data, error, revalidate } = usePromise(getTalk, [id]);
  if (error) return <ErrorView error={error} retry={revalidate} />;
  if (!data) return <Detail isLoading />;
  return (
    <Screen
      command="current-talk"
      t={data}
      refresh={() => {
        revalidate();
        refreshList();
      }}
    />
  );
}
function Screen({
  command,
  t,
  refresh,
  root = false,
}: {
  command: string;
  t: Talk;
  refresh: () => unknown;
  root?: boolean;
}) {
  const view = { talk: t, root };
  switch (command) {
    case "show-qr":
      return <QR {...view} />;
    case "questions":
      return <Questions {...view} />;
    case "quick-poll":
    case "generate-poll":
      return <Poll {...view} generate={command === "generate-poll"} />;
    case "audience":
      return <Audience {...view} />;
    case "feedback":
      return <Feedback {...view} />;
    default:
      return (
        <Detail
          markdown={`# ${escapeText(t.title)}\n\n${escapeText([t.event_name, t.event_location, t.scheduled_at.slice(0, 10)].filter(Boolean).join(" · "))}\n\n**${t.state.toUpperCase()}** ${t.demo_mode ? " · Demo — responses are not saved" : ""}\n\nAudience questions: ${t.audience_questions_enabled ? "On" : "Off"}  \nFeedback: ${t.feedback_enabled ? "On" : "Off"}  \nLive reactions: ${t.live_reactions_enabled ? "On" : "Off"}\n\n${escapeText(t.urls.tiny_overview)}`}
          actions={<Actions t={t} refresh={refresh} />}
        />
      );
  }
}
const instant = [
  "open-dashboard",
  "copy-audience-link",
  "copy-feedback-link",
  "start-talk",
  "end-talk",
  "toggle-demo",
];
export default function Search(props: LaunchProps<{ launchContext: { talkId?: number } }>) {
  const command = environment.entryPointName;
  const { data, error, isLoading, revalidate } = usePromise(talks, []);
  const { push } = useNavigation();
  const once = useRef(false);
  const items = (data ?? []).filter((t) =>
    command === "start-talk" ? t.state !== "running" : command === "end-talk" ? t.state === "running" : true,
  );
  const target = props.launchContext?.talkId
    ? items.find((t) => t.id === props.launchContext?.talkId)
    : ["search-talks", "start-talk", "feedback"].includes(command)
      ? undefined
      : current(items);
  async function run(t: Talk) {
    switch (command) {
      case "open-dashboard":
        return open(dashboard(t));
      case "copy-audience-link":
      case "copy-feedback-link":
        await Clipboard.copy(command === "copy-audience-link" ? t.urls.tiny_overview : t.urls.tiny_feedback);
        return showHUD(`Copied link · ${t.title}`);
      case "start-talk":
        return update(t, "run", "Start Talk", revalidate);
      case "end-talk":
        return update(t, "finish", "End Talk", revalidate);
      case "toggle-demo":
        return update(
          t,
          t.demo_mode ? "disable_demo" : "enable_demo",
          t.demo_mode ? "Disable Demo Mode" : "Enable Demo Mode",
          revalidate,
        );
      case "current-talk":
        push(<SelectedTalk id={t.id} refreshList={revalidate} />);
        break;
      default:
        push(<Screen command={command} t={t} refresh={revalidate} />);
    }
  }
  useEffect(() => {
    if (target && instant.includes(command) && !once.current) {
      once.current = true;
      void attempt(() => run(target));
    }
  }, [target, command]);
  if (error && !data) return <ErrorView error={error} retry={revalidate} />;
  if (target && !instant.includes(command))
    return <Screen root command={command} t={target} refresh={revalidate} />;
  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder={isLoading ? "Connecting to Inalia…" : "Search by talk or event"}
    >
      <List.EmptyView
        title={isLoading ? "Connecting to Inalia…" : "No matching talks"}
        description={
          isLoading
            ? "If prompted, complete sign-in in your browser."
            : "Create a talk or try another search."
        }
        actions={
          <ActionPanel>
            <Action.Push icon={Icon.Plus} title="Create Talk" target={<CreateTalk />} />
            <Action
              icon={Icon.TwoArrowsClockwise}
              title="Refresh"
              onAction={() => {
                revalidate();
              }}
            />
          </ActionPanel>
        }
      />
      {groups(items).map((group) => (
        <List.Section key={group.title} title={group.title}>
          {group.items.map((t) => (
            <List.Item
              key={t.id}
              title={t.title}
              subtitle={t.event_name ?? undefined}
              keywords={[t.event_location ?? "", String(t.number)]}
              icon={{
                source: Icon.CircleFilled,
                tintColor:
                  t.state === "running"
                    ? Color.Green
                    : t.state === "finished"
                      ? Color.SecondaryText
                      : Color.Purple,
              }}
              accessories={[
                ...(t.demo_mode ? [{ tag: "Demo" }] : []),
                t.state === "running"
                  ? { tag: { value: "Live", color: Color.Green } }
                  : { text: t.scheduled_at.slice(0, 10) },
              ]}
              actions={
                <Actions
                  t={t}
                  refresh={revalidate}
                  primary={
                    commands[command]
                      ? {
                          title: commands[command],
                          run: () => {
                            void attempt(() => run(t));
                          },
                        }
                      : undefined
                  }
                />
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
