import { LaunchContext } from "./model";

const PLACEHOLDER = /\{(path|dir|worktree|name|repo|branch)\}/gi;

/**
 * Replaces {path}, {dir}, {worktree}, {name}, {repo} and {branch} (any case) with the item's
 * values, as they are: quoting is up to the template. Other braces are left alone.
 */
export function expandPlaceholders(template: string, context: LaunchContext): string {
  return template.replace(PLACEHOLDER, (_whole, name: string) => {
    switch (name.toLowerCase()) {
      case "path":
        return context.path;
      case "dir":
        return context.dir;
      case "worktree":
        return context.worktree;
      case "name":
        return context.name;
      case "repo":
        return context.repo;
      default:
        return context.branch;
    }
  });
}
