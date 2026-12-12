import { spawn } from "node:child_process";
import type { PanelContent } from "./breakdown.ts";

/** Resolve when the final card is on screen. Omitting it cancels a pending card. */
export type FinishPanel = (content?: PanelContent) => Promise<boolean>;

/** One pipe, at most two frames. A pending panel is replaced in place, and
 * neither the payload nor app names appear in process arguments. */
export function startPanel(
  binary: string,
  pending?: PanelContent,
): FinishPanel {
  const child = spawn(binary, pending ? ["--live"] : [], {
    detached: true,
    stdio: ["pipe", "pipe", "ignore"],
  });
  let resolveReady!: (visible: boolean) => void;
  const ready = new Promise<boolean>((resolve) => {
    resolveReady = resolve;
  });
  let closed = false,
    sent = false;
  let line = "";
  let timer = setTimeout(() => close(false), 2000);
  /**
   * Complete a launch exactly once, including when an error, timeout and process exit
   * race each other.
   */
  function close(visible: boolean): void {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    child.stdin.destroy();
    child.stdout.destroy();
    if (!visible && child.exitCode === null && child.pid) child.kill();
    child.unref();
    resolveReady(visible);
  }
  child.once("error", () => close(false));
  child.once("close", () => close(false));
  child.stdin.once("error", () => close(false));
  child.stdout.once("error", () => close(false));
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    line += chunk;
    const parts = line.split("\n");
    line = parts.pop() ?? "";
    for (const part of parts) {
      if (pending && part === "pending") {
        if (!sent) {
          clearTimeout(timer);
          timer = setTimeout(() => close(false), 40_000);
        }
      } else {
        close(sent && part === "ready");
      }
    }
    if (line.length > 64) close(false);
  });
  if (pending) child.stdin.write(JSON.stringify(pending) + "\n");
  return (content) => {
    if (!closed && !sent) {
      if (!content) close(false);
      else {
        sent = true;
        clearTimeout(timer);
        timer = setTimeout(() => close(false), 2000);
        child.stdin.end(JSON.stringify(content) + "\n");
      }
    }
    return ready;
  };
}

/**
 * Send a single final frame. Return false when the caller needs to use the ordinary
 * Raycast HUD.
 */
export async function presentPanel(
  binary: string,
  content: PanelContent,
): Promise<boolean> {
  return startPanel(binary)(content);
}
