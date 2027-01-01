import { open } from "@raycast/api";

export function openInWinc(path: string) {
  return open(path, "com.deeix.winc");
}
