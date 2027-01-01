import { Color, Icon, List } from "@raycast/api";
import { memo } from "react";
import { Repository } from "../lib/documents";
import { branchOf, folderOf, isRead, isUncounted, nameOf } from "../lib/repos";
import { clean, cleanFolder, count, moment, nowSeconds } from "../lib/text";
import { RepositoryActions } from "./actions";
import { CHECKS, iconOf } from "./look";

const FETCHED = "as of the last fetch";

/**
 * When and where the checks were read: they are the remote's, whatever branch is checked out here.
 * The hour, not how long ago: a row is drawn once, and stays.
 */
const aboutChecks = ({ checks, checksBranch, checksReadAt }: Repository) =>
  [
    checks && `Checks ${CHECKS[checks].title.toLowerCase()}`,
    checksBranch && `on ${clean(checksBranch, 80)}`,
    checksReadAt !== null && `read at ${moment(checksReadAt, nowSeconds())}`,
  ]
    .filter(Boolean)
    .join(", ");

function accessoriesOf(repository: Repository): List.Item.Accessory[] {
  const { changes, staged, conflicts, ahead, behind, checks } = repository;
  const accessories: List.Item.Accessory[] = [];
  if (!isRead(repository)) accessories.push({ text: "Not read yet" });
  if (conflicts) accessories.push({ tag: { value: count(conflicts, "conflict"), color: Color.Red } });
  if (changes) {
    accessories.push({
      tag: { value: count(changes, "change"), color: Color.Orange },
      tooltip: staged ? `${count(changes, "changed file")}, ${staged} staged` : count(changes, "changed file"),
    });
  }
  if (ahead) accessories.push({ icon: Icon.ArrowUp, text: String(ahead), tooltip: `${ahead} to push, ${FETCHED}` });
  if (behind) {
    accessories.push({ icon: Icon.ArrowDown, text: String(behind), tooltip: `${behind} to pull, ${FETCHED}` });
  }
  if (isUncounted(repository)) {
    accessories.push({ text: "No remote branch", tooltip: "Nothing counts the commits that were never pushed" });
  }
  if (checks) accessories.push({ icon: CHECKS[checks].icon, tooltip: aboutChecks(repository) });
  return accessories;
}

const { Label, Separator, TagList } = List.Item.Detail.Metadata;

/** A value as a tag: Raycast 2 cuts a label that starts with a digit, and `510-raycast` is a branch. */
const TagRow = (props: { title: string; value: string; color?: Color }) => (
  <TagList title={props.title}>
    <TagList.Item text={props.value} color={props.color} />
  </TagList>
);

/** A figure. A null one is said to be unknown, never drawn as 0; the colour is for one that waits. */
const Figure = (props: { title: string; value: number | null; unknown: string; color: Color }) =>
  props.value === null ? (
    <Label title={props.title} text={props.unknown} />
  ) : (
    <TagRow title={props.title} value={String(props.value)} color={props.value > 0 ? props.color : undefined} />
  );

function Pane({ repository }: { repository: Repository }) {
  const { branch, upstream, worktree, ahead, behind, checks, checksBranch, checksReadAt } = repository;
  const unread = "Not read yet";
  const uncounted = !isRead(repository) ? unread : "No remote branch to count against";
  return (
    <List.Item.Detail
      metadata={
        <List.Item.Detail.Metadata>
          <Label title="Folder" text={folderOf(repository)} />
          {branch ? (
            <TagRow title="Branch" value={branchOf(repository)} />
          ) : (
            <Label title="Branch" text={branchOf(repository)} />
          )}
          <Label title="Follows" text={upstream ? clean(upstream, 150) : isRead(repository) ? "Nothing" : unread} />
          {worktree && <Label title="Kind" text="Linked worktree" />}
          <Separator />
          <Figure title="Changed Files" value={repository.changes} unknown={unread} color={Color.Orange} />
          <Figure title="Staged" value={repository.staged} unknown={unread} color={Color.PrimaryText} />
          <Figure title="In Conflict" value={repository.conflicts} unknown={unread} color={Color.Red} />
          <Separator />
          <Figure title="To Push" value={ahead} unknown={uncounted} color={Color.Blue} />
          <Figure title="To Pull" value={behind} unknown={uncounted} color={Color.Blue} />
          {(ahead !== null || behind !== null) && <Label title="Counted" text="At the last fetch" />}
          <Separator />
          {checks ? (
            <TagRow title="Checks" value={CHECKS[checks].title} color={CHECKS[checks].color} />
          ) : (
            <Label title="Checks" text={checksReadAt === null ? "Not read by FinderGit" : "None reported"} />
          )}
          {checksReadAt !== null && checksBranch && <TagRow title="Checks On" value={clean(checksBranch, 150)} />}
          {checksReadAt !== null && <TagRow title="Checks Read" value={moment(checksReadAt, nowSeconds())} />}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

type Props = {
  repository: Repository;
  /** The folder it is in, when another one has its name. */
  folder?: string;
  showsPane: boolean;
  onTogglePane: () => void;
  onRefresh: () => void;
};

/** A row, drawn again only when its repository changes: there can be hundreds. */
export const RepositoryItem = memo(function RepositoryItem({ repository, folder, ...pane }: Props) {
  const branch = branchOf(repository);
  return (
    <List.Item
      id={repository.path}
      icon={iconOf(repository)}
      title={{ value: nameOf(repository), tooltip: folderOf(repository) }}
      subtitle={folder ? `${branch}  ·  ${cleanFolder(folder, 80)}` : branch}
      // beside the pane, which says all of it, there is no room for them
      accessories={pane.showsPane ? undefined : accessoriesOf(repository)}
      detail={pane.showsPane ? <Pane repository={repository} /> : undefined}
      actions={<RepositoryActions repository={repository} {...pane} />}
    />
  );
});
