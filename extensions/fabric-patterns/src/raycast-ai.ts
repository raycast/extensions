import { AI, environment } from "@raycast/api";
import { buildArgv, type RunSpec } from "../lib/argv";
import { raycastPrompt, renderOnly } from "../lib/dry-run";
import { type AbortOutcome, type RunHandle, type RunResult, runFabric, stdinFor } from "../lib/runner";

/** True when this Raycast account can use Raycast AI; the Raycast AI choice shows only then. */
export const canUseRaycastAI = () => environment.canAccess(AI);

/**
 * A run on Raycast AI (ISC-125), shaped like runFabric's handle so the Result view, Stop and delivery
 * are unchanged. fabric renders the prompt with --dry-run (no model, vendor, thinking or search: it
 * calls no model), then AI.ask answers it, streamed. Stop during the preview sends nothing to Raycast;
 * Stop during the answer aborts it. Never retried.
 */
export function runRaycastAI(
  fabricPath: string,
  spec: RunSpec,
  opts: { onText?: (t: string) => void } = {},
): RunHandle {
  // Every way into a Raycast AI run passes here, so access is checked once: never another model instead.
  if (!canUseRaycastAI())
    return {
      done: Promise.resolve({
        code: 1,
        stdout: "",
        stderr: "Raycast AI isn't available on this account.",
        aborted: false,
      }),
      abort: () => "over",
    };
  const preview = runFabric(fabricPath, buildArgv({ ...renderOnly(spec), dryRun: true }), {
    stdin: stdinFor(spec.input),
  });
  const controller = new AbortController();
  let stopped = false;
  let asking = false;

  const done = (async (): Promise<RunResult> => {
    const r = await preview.done;
    if (stopped || r.aborted || r.code !== 0) return { ...r, stdout: "", aborted: r.aborted || stopped };
    const rendered = raycastPrompt(r.stdout, stdinFor(spec.input));
    if (!rendered.ok) return { code: 1, stdout: "", stderr: rendered.error, aborted: false };
    asking = true;
    let text = "";
    try {
      const ask = AI.ask(rendered.prompt, {
        signal: controller.signal,
        ...(rendered.creativity !== undefined ? { creativity: rendered.creativity } : {}),
      });
      ask.on("data", (chunk: string) => {
        text += chunk;
        opts.onText?.(chunk);
      });
      const answer = await ask;
      // The API doesn't say whether an aborted ask rejects or resolves early: a Stop is a stop either way,
      // so a cut-off answer is never delivered as a finished one.
      if (stopped) return { code: null, stdout: answer || text, stderr: "", aborted: true };
      return { code: 0, stdout: answer || text, stderr: "", aborted: false };
    } catch (e) {
      if (stopped) return { code: null, stdout: text, stderr: "", aborted: true };
      return {
        code: 1,
        stdout: text,
        stderr: `Raycast AI: ${e instanceof Error ? e.message : String(e)}`,
        aborted: false,
      };
    }
  })();

  return {
    done,
    abort(): AbortOutcome {
      if (stopped) return "over";
      stopped = true;
      if (asking) {
        controller.abort();
        return "stopping";
      }
      return preview.abort();
    },
  };
}
