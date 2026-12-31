import { LaunchType, launchCommand } from "@raycast/api";
import { readyMintCLI } from "../mint-ai";

// Optimize Storage lives in Free Disk and Auto Care in Mac Status since 2026-11-12; their names stay as choices,
// so an answer that asks for them still opens the right place.
const COMMANDS: Record<string, { name: string; title: string; context?: Record<string, string> }> = {
  "free-disk": { name: "mint-scan", title: "Free Disk" },
  "optimize-storage": { name: "mint-scan", title: "Free Disk at Optimizable", context: { bucket: "optimizable" } },
  "free-memory": { name: "mint-memory", title: "Free Memory" },
  "organize-folder": { name: "mint-organize", title: "Organize a Folder" },
  "uninstall-app": { name: "mint-uninstall", title: "Uninstall App" },
  "disk-growth": { name: "mint-why", title: "Show Disk Growth" },
  status: { name: "mint-status", title: "Mac Status" },
  "auto-care": { name: "mint-status", title: "Mac Status, where Auto Care is set" },
};

type Input = {
  /**
   * Which Mint command to open: free-disk to clean caches, build output and chosen files; optimize-storage to make
   * identical copies share storage and store idle files compressed, without deleting anything; free-memory to quit idle apps; organize-folder to sort a
   * folder's loose files; uninstall-app to remove an app and its leftovers; disk-growth for what grew this week;
   * status for what can come back with each thing's Auto Care; auto-care for the same page, where the person turns
   * Auto Care on or off.
   */
  command:
    | "free-disk"
    | "optimize-storage"
    | "free-memory"
    | "organize-folder"
    | "uninstall-app"
    | "disk-growth"
    | "status"
    | "auto-care";
};

/**
 * Opens one of Mint's commands in Raycast so the person can see what it would do and confirm it there. Nothing is
 * removed, quit or moved by this tool itself.
 */
export default async function tool({ command }: Input) {
  const target = COMMANDS[command];
  if (!target) throw new Error(`Unknown Mint command: ${command}`);
  // Without Mint the command would open its install page; say that instead.
  readyMintCLI();
  await launchCommand({ name: target.name, type: LaunchType.UserInitiated, context: target.context });
  return `Opened ${target.title}. Nothing has changed yet: the person reviews it there and confirms.`;
}
