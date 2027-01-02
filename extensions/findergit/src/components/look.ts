import { Color, Icon, Image } from "@raycast/api";
import { Checks, Repository } from "../lib/documents";
import { isRead } from "../lib/repos";

export const CHECKS: Record<Checks, { title: string; icon: Image.ImageLike; color: Color }> = {
  failing: { title: "Failing", icon: { source: Icon.XMarkCircle, tintColor: Color.Red }, color: Color.Red },
  pending: { title: "Running", icon: { source: Icon.CircleProgress50, tintColor: Color.Yellow }, color: Color.Yellow },
  passing: { title: "Passing", icon: { source: Icon.CheckCircle, tintColor: Color.Green }, color: Color.Green },
};

/** What it is, and whether FinderGit has read it yet. Its state is in the accessories, in words. */
export const iconOf = (repository: Repository): Image.ImageLike => ({
  source: repository.worktree ? Icon.Tree : Icon.Folder,
  tintColor: isRead(repository) ? Color.PrimaryText : Color.SecondaryText,
});
