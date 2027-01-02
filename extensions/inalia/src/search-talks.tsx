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
import { control, getTalk, PresentationChange, talks } from "./api";
import { current, deckUrl, escapeText, groups, schedule, Talk } from "./model";
import { attempt, change, ErrorView, QR } from "./shared";
import { Poll, Questions } from "./polls";
import { Audience, Feedback } from "./results";
import CreateTalk from "./create-talk";

const features = {
  audience_questions_enabled: "Audience Questions",
  feedback_enabled: "Feedback",
  live_reactions_enabled: "Live Reactions",
} as const;
const dashboard = (t: Talk) => `${t.urls.admin}/dashboard`;
function update(t: Talk, action: PresentationChange, title: string, refresh: () => unknown) {
  const warning =
    (typeof action === "object" && "demo_mode" in action && action.demo_mode) ||
    (t.demo_mode && action === "run")
      ? "\nDemo mode: responses will not be saved."
      : action === "finish"
        ? "\nThis ends participation for everyone."
        : "";
  return change(`${title}?`, t.title + warning, () => control(t, action), refresh);
}
function Actions({
  t,
  refresh,
  command = "",
  select,
}: {
  t: Talk;
  refresh: () => unknown;
  command?: string;
  select?: () => void;
}) {
  const toggle = t.demo_mode ? "Disable Demo Mode" : "Enable Demo Mode";
  const actions = {
    "open-dashboard": <Action.OpenInBrowser title="Open Dashboard" url={dashboard(t)} />,
    "copy-audience-link": (
      <Action.CopyToClipboard
        title="Copy Audience Link"
        content={t.urls.tiny_overview}
        shortcut={{ modifiers: ["cmd"], key: "c" }}
      />
    ),
    "copy-feedback-link": (
      <Action.CopyToClipboard
        title="Copy Feedback Link"
        content={t.urls.tiny_feedback}
        shortcut={Keyboard.Shortcut.Common.Copy}
      />
    ),
    "show-qr": (
      <Action.Push
        icon={Icon.Image}
        title="Show QR Code"
        target={<QR talk={t} />}
        shortcut={{ modifiers: ["cmd", "opt"], key: "q" }}
      />
    ),
    "end-talk": (
      <Action icon={Icon.Stop} title="End Talk" onAction={() => update(t, "finish", "End Talk", refresh)} />
    ),
    "start-talk": (
      <Action
        icon={Icon.Play}
        title="Start Talk"
        shortcut={{ modifiers: ["cmd", "opt"], key: "s" }}
        onAction={() => update(t, "run", "Start Talk", refresh)}
      />
    ),
    "toggle-demo": (
      <Action
        icon={Icon.Switch}
        title={toggle}
        onAction={() => update(t, { demo_mode: !t.demo_mode }, toggle, refresh)}
      />
    ),
    audience: (
      <Action.Push
        icon={Icon.SpeechBubble}
        title="Audience Questions"
        target={<Audience talk={t} />}
        shortcut={{ modifiers: ["cmd"], key: "j" }}
      />
    ),
    questions: <Action.Push icon={Icon.List} title="Browse Questions" target={<Questions talk={t} />} />,
    "quick-poll": <Action.Push icon={Icon.BarChart} title="Create Quick Poll" target={<Poll talk={t} />} />,
    feedback: <Action.Push icon={Icon.Heart} title="Feedback Inbox" target={<Feedback talk={t} />} />,
    "current-talk": <Action icon={Icon.Microphone} title="Current Talk" onAction={select} />,
    "generate-poll": (
      <Action.Push
        icon={Icon.Wand}
        title="Generate Poll from Selection"
        target={<Poll talk={t} generate />}
      />
    ),
  };
  const secondary = (name: keyof typeof actions) => (command === name ? null : actions[name]);
  return (
    <ActionPanel>
      {Object.hasOwn(actions, command) && actions[command as keyof typeof actions]}
      {secondary("open-dashboard")}
      {secondary("copy-audience-link")}
      {secondary("copy-feedback-link")}
      {secondary("show-qr")}
      {t.deck_url && deckUrl.safeParse(t.deck_url).success && (
        <Action.OpenInBrowser title="Open Slides" url={t.deck_url} shortcut={Keyboard.Shortcut.Common.Open} />
      )}
      <ActionPanel.Section title="Presentation">
        {secondary(t.state === "running" ? "end-talk" : "start-talk")}
        {secondary("toggle-demo")}
        {(Object.keys(features) as (keyof typeof features)[]).map((feature) => {
          const enabled = t[feature];
          const title = `${enabled ? "Disable" : "Enable"} ${features[feature]}`;
          return (
            <Action
              key={feature}
              icon={Icon.Switch}
              title={title}
              onAction={() => update(t, { [feature]: !enabled }, title, refresh)}
            />
          );
        })}
      </ActionPanel.Section>
      <ActionPanel.Section title="Audience">
        {secondary("audience")}
        {secondary("questions")}
        {secondary("quick-poll")}
        {secondary("feedback")}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.Push
          icon={Icon.Pencil}
          title="Edit Talk"
          target={<CreateTalk talk={t} refresh={refresh} />}
        />
        <Action.OpenInBrowser title="Open Talk in Browser" url={t.urls.admin} />
        <Action.Push icon={Icon.Plus} title="Create Talk" target={<CreateTalk refresh={refresh} />} />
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
function SelectedTalk({ id, refreshList }: { id: string; refreshList: () => unknown }) {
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
          markdown={`# ${escapeText(t.title)}\n\n${escapeText([t.event_name, t.event_location, schedule(t)].filter(Boolean).join(" · "))}\n\n**${t.state.toUpperCase()}** ${t.demo_mode ? " · Demo — responses are not saved" : ""}\n\nAudience questions: ${t.audience_questions_enabled ? "On" : "Off"}  \nFeedback: ${t.feedback_enabled ? "On" : "Off"}  \nLive reactions: ${t.live_reactions_enabled ? "On" : "Off"}\n\n${escapeText(t.urls.tiny_overview)}`}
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
export default function Search(props: LaunchProps<{ launchContext: { talkId?: string } }>) {
  const command = environment.entryPointName;
  const { data, error, isLoading, revalidate } = usePromise(talks, []);
  const { push } = useNavigation();
  const once = useRef(false);
  const items = (data ?? []).filter((t) =>
    command === "start-talk" ? t.state !== "running" : command === "end-talk" ? t.state === "running" : true,
  );
  const autoSelect = !["search-talks", "start-talk", "feedback"].includes(command);
  const targetId = props.launchContext?.talkId ?? (autoSelect ? current(data ?? [])?.id : undefined);
  const target = targetId ? items.find((t) => t.id === targetId) : undefined;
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
          { demo_mode: !t.demo_mode },
          t.demo_mode ? "Disable Demo Mode" : "Enable Demo Mode",
          revalidate,
        );
    }
  }
  useEffect(() => {
    if (target && instant.includes(command) && !once.current) {
      once.current = true;
      void attempt(() => run(target));
    }
  }, [target, command]);
  if (error) return <ErrorView error={error} retry={revalidate} />;
  if (target && !instant.includes(command))
    return <Screen root command={command} t={target} refresh={revalidate} />;
  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder={isLoading ? "Connecting to Inalia…" : "Search by talk or event"}
    >
      <List.EmptyView
        title={isLoading ? "Connecting to Inalia…" : "No matching talks"}
        description={isLoading ? undefined : "Create a talk or try another search."}
        actions={
          <ActionPanel>
            <Action.Push icon={Icon.Plus} title="Create Talk" target={<CreateTalk refresh={revalidate} />} />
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
                  : { text: schedule(t) },
              ]}
              actions={
                <Actions
                  t={t}
                  refresh={revalidate}
                  command={command}
                  select={() => push(<SelectedTalk id={t.id} refreshList={revalidate} />)}
                />
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
