import { Action, ActionPanel, Color, Icon, Image, List } from "@raycast/api";
import { Answer } from "../lib/documents";
import { DOWNLOAD_URL, explain, FailureKind, HELP_URL, NetfoxFailure } from "../lib/failure";
import { ago, dateTime, escapeMarkdown, nowSeconds } from "../lib/text";
import { OpenNetfoxAction, RefreshAction } from "./actions";

const ICON: Record<FailureKind, Image.ImageLike> = {
  missing: Icon.Download,
  outdated: Icon.Download,
  notRunning: Icon.Power,
  notAllowed: { source: Icon.Lock, tintColor: Color.Orange },
  noAnswer: Icon.Hourglass,
  noDevice: Icon.QuestionMarkCircle,
  severalDevices: Icon.Devices,
  staleList: Icon.Clock,
  notUnderstood: Icon.ExclamationMark,
  newerFormat: Icon.ArrowUpCircle,
  unreadable: Icon.ExclamationMark,
};

type Props = { failure: NetfoxFailure; onRefresh: () => void };

/** What gets out of this failure first, then the rest that may help. */
function FailureActions({ failure, onRefresh }: Props) {
  const download = <Action.OpenInBrowser title="Download Netfox" url={DOWNLOAD_URL} icon={Icon.Download} />;
  const refresh = <RefreshAction onRefresh={onRefresh} />;
  switch (failure.kind) {
    case "missing":
      return (
        <ActionPanel>
          {download}
          {refresh}
        </ActionPanel>
      );
    case "outdated":
      return (
        <ActionPanel>
          {download}
          <OpenNetfoxAction />
          {refresh}
        </ActionPanel>
      );
    case "notRunning":
    case "notAllowed":
      return (
        <ActionPanel>
          <OpenNetfoxAction />
          <Action.OpenInBrowser title="How to Allow It in Netfox" url={HELP_URL} icon={Icon.Book} />
          {refresh}
        </ActionPanel>
      );
    default:
      return (
        <ActionPanel>
          {failure.kind === "staleList" ? <RefreshAction title="Refresh the List" onRefresh={onRefresh} /> : refresh}
          <OpenNetfoxAction />
        </ActionPanel>
      );
  }
}

/** The whole list, when there is no answer to show. */
export function FailureView(props: Props) {
  const { title, text } = explain(props.failure);
  return (
    <List.EmptyView
      icon={ICON[props.failure.kind]}
      title={title}
      description={text}
      actions={<FailureActions {...props} />}
    />
  );
}

/** The first row over a remembered answer: that it is one, and how old. */
export function RememberedSection(props: Props & { asOf: number }) {
  const { title, text } = explain(props.failure);
  const age = ago(props.asOf, nowSeconds());
  return (
    <List.Section title={title}>
      <List.Item
        id="remembered"
        icon={{ source: Icon.Clock, tintColor: Color.Orange }}
        title={`Last Answer: ${age}`}
        detail={
          <List.Item.Detail
            markdown={`## Its last answer: ${escapeMarkdown(age)}\n\nThis is what Netfox knew on ${escapeMarkdown(dateTime(props.asOf))}. Who is online, and which ports are open, can have changed since.\n\n${escapeMarkdown(text)}`}
          />
        }
        actions={<FailureActions {...props} />}
      />
    </List.Section>
  );
}

/** The last rows: that its names are masked, and what this answer cannot say, in Netfox's words. */
export function NotesSection(props: {
  answer: Pick<Answer<object>, "notMeasured" | "demoMode">;
  onRefresh: () => void;
}) {
  const { notMeasured, demoMode } = props.answer;
  if (!demoMode && notMeasured.length === 0) return null;
  const actions = (
    <ActionPanel>
      <OpenNetfoxAction />
      <RefreshAction onRefresh={props.onRefresh} />
    </ActionPanel>
  );
  // short titles: beside the side pane there is room for two or three words
  return (
    <List.Section title="About This Answer">
      {demoMode && (
        <List.Item
          id="demo-mode"
          icon={{ source: Icon.EyeDisabled, tintColor: Color.SecondaryText }}
          title="Demo Mode Is On"
          detail={
            <List.Item.Detail
              markdown={
                "## Demo Mode is on in Netfox\n\nNames and MAC addresses are masked, and some data may be invented."
              }
            />
          }
          actions={actions}
        />
      )}
      {notMeasured.length > 0 && (
        <List.Item
          id="not-measured"
          icon={{ source: Icon.Info, tintColor: Color.SecondaryText }}
          title="Not Measured"
          accessories={[{ text: String(notMeasured.length) }]}
          detail={
            <List.Item.Detail
              markdown={`## What this answer cannot say\n\n${notMeasured.map((note) => `- ${escapeMarkdown(note)}`).join("\n\n")}`}
            />
          }
          actions={actions}
        />
      )}
    </List.Section>
  );
}
