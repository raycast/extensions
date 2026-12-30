import { useEffect, useRef, useState } from "react";
import { Action, ActionPanel, Detail, Icon, Keyboard, getPreferenceValues } from "@raycast/api";
import { resolveEngine, engineSettings } from "../lib/ai-engines.js";
import { errorText, plural } from "../lib/format.js";
import { queryTerms, searchLibrary } from "../lib/library.js";
import { Passage, libraryPrompt, linkCitations, passagesFor } from "../lib/library-ask.js";
import { libraryDir, playAt } from "../lib/library-run.js";
import { momentTime } from "../lib/play-at.js";

/** Items whose passages the model may get. */
const MOST = 12;

/** One question answered by AI from what the library says about it. */
export function AskLibrary({ question }: { question: string }) {
  const [answer, setAnswer] = useState("");
  const [status, setStatus] = useState<string | undefined>("Searching the library…");
  const [passages, setPassages] = useState<Passage[]>([]);
  const [failure, setFailure] = useState<string>();
  const [engineTitle, setEngineTitle] = useState<string>();
  const [asked, setAsked] = useState(0);
  const running = useRef<AbortController | undefined>(undefined);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    running.current = controller;
    setAnswer("");
    setFailure(undefined);
    const work = async () => {
      const root = libraryDir();
      const { hits } = await searchLibrary(root, question, { limit: MOST, signal });
      const settings = getPreferenceValues<Preferences.SearchLibrary>();
      const engine = await resolveEngine(settings.aiEngine, engineSettings(settings));
      if (signal.aborted) return;
      // Room for the question, the instructions and the answer.
      const found = passagesFor(root, hits, Math.min(24_000, Math.floor(engine.contextBudget * 0.6)));
      setPassages(found);
      setEngineTitle(engine.title);
      if (found.length === 0) {
        setFailure("Nothing in your library is about this. Try the words that are used in the videos.");
        return;
      }
      setStatus(`Reading ${plural(found.length, "passage")}…`);
      const { instructions, prompt } = libraryPrompt(question, found);
      const said = await engine.complete(instructions, prompt, {
        signal,
        onData: (text) => {
          if (signal.aborted) return;
          setStatus(undefined);
          setAnswer(text);
        },
        onStatus: (note) => !signal.aborted && setStatus(note),
      });
      if (!signal.aborted) setAnswer(said);
    };
    work()
      .catch((error: unknown) => {
        if (!signal.aborted) setFailure(errorText(error));
      })
      .finally(() => {
        if (!signal.aborted) setStatus(undefined);
      });
    return () => controller.abort();
  }, [question, asked]);

  const text = linkCitations(answer, passages);
  const cited = passages.filter((p) => answer.includes(`[${p.n}]`));
  const body = [text, failure && `*${failure}*`, status && `*${status}*`].filter(Boolean).join("\n\n");
  const playable = cited.filter((p) => p.start !== null).slice(0, 9);
  return (
    <Detail
      isLoading={status !== undefined}
      navigationTitle={engineTitle ? `Ask Library · ${engineTitle}` : "Ask Library"}
      markdown={`## ${queryTerms(question).length > 0 ? question.replace(/[\r\n#*_`]/g, " ") : "Ask Library"}\n\n${body}`}
      actions={
        <ActionPanel>
          {playable.map((p) => (
            <Action
              key={p.n}
              icon={Icon.Play}
              title={`Play ${p.item.title.slice(0, 50)} from ${momentTime(p.start ?? 0)}`}
              onAction={() => playAt(p.item, p.start ?? 0).catch((error) => setFailure(errorText(error)))}
            />
          ))}
          {answer && (
            <Action.CopyToClipboard title="Copy Answer" content={text} shortcut={Keyboard.Shortcut.Common.Copy} />
          )}
          {status === undefined && (
            <Action
              icon={Icon.ArrowClockwise}
              title="Ask Again"
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={() => {
                setStatus("Searching the library…");
                setAsked((n) => n + 1);
              }}
            />
          )}
        </ActionPanel>
      }
    />
  );
}
