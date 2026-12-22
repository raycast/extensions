import { connectWorktreeFrom } from "./worktree";

export default function ConnectClipboardWorktreeCommand() {
  return connectWorktreeFrom("clipboard");
}
