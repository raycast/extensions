import { Action, ActionPanel, Color, Icon, Image, List } from "@raycast/api";
import { DOWNLOAD_URL, explain, FailureKind, FinderGitFailure, wayOut } from "../lib/failure";
import { Reading, trueAt } from "../lib/findergit";
import { dateTime, moment, nowSeconds } from "../lib/text";
import { OpenAndRefreshPanel, OpenFinderGitAction, RefreshAction } from "./actions";

const ICON: Record<FailureKind, Image.ImageLike> = {
  missing: Icon.Download,
  outdated: Icon.Download,
  neverWritten: Icon.Power,
  noAnswer: Icon.Hourglass,
  nothingThere: Icon.QuestionMarkCircle,
  couldNotOpen: Icon.ExclamationMark,
  notUnderstood: Icon.ExclamationMark,
  newerFormat: Icon.ArrowUpCircle,
  unreadable: Icon.ExclamationMark,
};

type Props = { failure: FinderGitFailure; onRefresh: () => void };

/** What gets out of this failure first, then the rest that may help. */
function FailureActions({ failure, onRefresh }: Props) {
  const out = wayOut(failure);
  if (out === "open") return <OpenAndRefreshPanel onRefresh={onRefresh} />;
  return (
    <ActionPanel>
      {out === "download" && (
        <Action.OpenInBrowser title="Download FinderGit" url={DOWNLOAD_URL} icon={Icon.Download} />
      )}
      {out === "retry" && <RefreshAction onRefresh={onRefresh} />}
      {failure.kind !== "missing" && <OpenFinderGitAction />}
      {out === "download" && <RefreshAction onRefresh={onRefresh} />}
    </ActionPanel>
  );
}

/** The whole list, when there is nothing to show. */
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

/** Why a list is not of now. */
export const whyOld = (failure: FinderGitFailure | null) =>
  failure
    ? explain(failure)
    : {
        title: "FinderGit Is Not Following Them Now",
        text: "No window of FinderGit is open. Open it, and this list comes up to date by itself.",
      };

/** What can bring it up to date. */
export const OldListActions = ({ failure, onRefresh }: { failure: FinderGitFailure | null; onRefresh: () => void }) =>
  failure ? <FailureActions failure={failure} onRefresh={onRefresh} /> : <OpenAndRefreshPanel onRefresh={onRefresh} />;

/**
 * The first row over a list that is not of now, and how old it is: FinderGit has no window open to
 * follow the repositories, or it has just failed to answer.
 */
export function OldListSection(props: { reading: Reading; failure: FinderGitFailure | null; onRefresh: () => void }) {
  const { reading, failure, onRefresh } = props;
  const time = trueAt(reading);
  const { title, text } = whyOld(failure);
  return (
    <List.Section title={title}>
      <List.Item
        id="old-list"
        icon={{ source: Icon.Clock, tintColor: Color.Orange }}
        // the hour, not how long ago: a list that does not change is not drawn again
        title={`As They Stood, ${moment(time, nowSeconds())}`}
        detail={<List.Item.Detail markdown={`## As they stood on ${dateTime(time)}\n\n${text}`} />}
        actions={<OldListActions failure={failure} onRefresh={onRefresh} />}
      />
    </List.Section>
  );
}
