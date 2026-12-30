import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { useState } from "react";
import { prompts } from "../data/prompts.schema";
import { PROMPT_KIND_LABEL, savedQuestion } from "../lib/reflection";
import { useSaved } from "../lib/saved";
import { ReflectionForm } from "./ReflectionForm";

export function PromptBrowser() {
  const [kind, setKind] = useState("all");
  const saved = useSaved();
  const visible = kind === "all" ? prompts : prompts.filter((prompt) => prompt.kind === kind);
  return (
    <List
      navigationTitle="Browse Questions"
      isLoading={saved.isLoading}
      searchBarPlaceholder="Search questions"
      searchBarAccessory={
        <List.Dropdown tooltip="Show" value={kind} onChange={setKind}>
          <List.Dropdown.Item title="All Questions" value="all" />
          <List.Dropdown.Item title="About a Person" value="person" />
          <List.Dropdown.Item title="About an Experience" value="experience" />
        </List.Dropdown>
      }
    >
      <List.EmptyView
        title="No matching questions"
        description="Try another word or change the filter."
        icon={Icon.MagnifyingGlass}
      />
      {visible.map((prompt) => {
        const isSaved = saved.isSaved(savedQuestion(prompt));
        return (
          <List.Item
            key={prompt.id}
            id={prompt.id}
            title={prompt.text}
            icon={prompt.kind === "person" ? Icon.Person : Icon.Sun}
            keywords={[prompt.context, ...prompt.examples]}
            accessories={[
              ...(isSaved ? [{ icon: Icon.Bookmark, tooltip: "Saved" }] : []),
              { text: PROMPT_KIND_LABEL[prompt.kind] },
            ]}
            actions={
              <ActionPanel>
                <Action.Push title="Write an Answer" icon={Icon.Pencil} target={<ReflectionForm prompt={prompt} />} />
                <Action
                  title={isSaved ? "Remove from Saved" : "Save Question"}
                  icon={isSaved ? Icon.MinusCircle : Icon.Bookmark}
                  shortcut={Keyboard.Shortcut.Common.Save}
                  onAction={() => saved.toggle(savedQuestion(prompt))}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
