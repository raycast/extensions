import { Action, ActionPanel, Detail, Icon, Keyboard, type LaunchProps, showToast, Toast } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { PromptBrowser } from "./components/PromptBrowser";
import { ReflectionForm } from "./components/ReflectionForm";
import { SavedList } from "./components/SavedList";
import { prompts } from "./data/prompts.schema";
import { pickFresh } from "./lib/pick";
import { PROMPT_KIND_LABEL, savedQuestion } from "./lib/reflection";
import { SAVE_SHORTCUT, useSaved } from "./lib/saved";
import { getRecent } from "./lib/storage";
import type { Prompt } from "./types";

export default function Command(props: LaunchProps<{ launchContext: { promptId?: string } }>) {
  const requestedId = props.launchContext?.promptId;
  const [current, setCurrent] = useState<Prompt | undefined>(() => prompts.find((prompt) => prompt.id === requestedId));
  const [isLoading, setIsLoading] = useState(!current);
  const [seen, setSeen] = useState<string[]>(() => (current ? [current.id] : []));
  const picking = useRef(false);
  const saved = useSaved();

  async function nextPrompt() {
    if (picking.current) return;
    picking.current = true;
    setIsLoading(true);
    try {
      const recent = await getRecent("prompts");
      const next = pickFresh(prompts, [...seen, ...recent], current?.id);
      setCurrent(next);
      if (next) setSeen((previous) => [next.id, ...previous.filter((id) => id !== next.id)]);
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Couldn't load a question",
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      picking.current = false;
      setIsLoading(false);
    }
  }

  useEffect(() => {
    if (!current) nextPrompt();
  }, []);

  const markdown = current
    ? [
        `# ${current.text}`,
        current.context,
        ...(current.examples.length ? ["## For example", ...current.examples.map((example) => `- ${example}`)] : []),
      ].join("\n\n")
    : isLoading
      ? ""
      : "## No question loaded\n\nTry another question, or browse them all.";

  const isSaved = current ? saved.isSaved(savedQuestion(current)) : false;

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      metadata={
        current && (
          <Detail.Metadata>
            <Detail.Metadata.Label title="About" text={PROMPT_KIND_LABEL[current.kind]} />
            {isSaved && <Detail.Metadata.Label title="Saved" icon={Icon.Bookmark} />}
          </Detail.Metadata>
        )
      }
      actions={
        <ActionPanel>
          {current && (
            <Action.Push title="Write an Answer" icon={Icon.Pencil} target={<ReflectionForm prompt={current} />} />
          )}
          <Action
            title="Next Question"
            icon={Icon.Shuffle}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={nextPrompt}
          />
          {current && (
            <Action
              title={isSaved ? "Remove from Saved" : "Save Question"}
              icon={isSaved ? Icon.MinusCircle : Icon.Bookmark}
              shortcut={SAVE_SHORTCUT}
              onAction={() => saved.toggle(savedQuestion(current))}
            />
          )}
          <ActionPanel.Section>
            <Action.Push
              title="Browse Questions"
              icon={Icon.List}
              shortcut={{ macOS: { modifiers: ["cmd"], key: "b" }, Windows: { modifiers: ["ctrl"], key: "b" } }}
              target={<PromptBrowser />}
            />
            <Action.Push
              title="Open Saved"
              icon={Icon.Bookmark}
              shortcut={Keyboard.Shortcut.Common.Open}
              target={<SavedList />}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
