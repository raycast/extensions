import { Action, ActionPanel, Clipboard, Icon, List, open, popToRoot } from "@raycast/api";
import { useEffect, useState } from "react";
import { PreferencesAction, run } from "./components/common";
import { readApi } from "./connections";
import { findUrl } from "./lib/format";

type Target = "later" | "memory";

async function save(url: string, target: Target) {
  const api = readApi();
  const outcome = await run(
    `Saving ${new URL(url).hostname}`,
    async () => {
      if (target === "memory") {
        const kept = await api.keep({ url });
        return { title: kept.title, link: api.keptUrl(kept.id) };
      }
      const article = await api.savePage(url);
      return { title: article.title, link: api.articleUrl(article.id) };
    },
    target === "memory" ? "Kept in memory" : "Saved to Later",
  );
  if (!outcome.ok) return;
  outcome.toast.message = outcome.result.title;
  outcome.toast.primaryAction = { title: "Open in OpenTodo Read", onAction: () => open(outcome.result.link) };
  await popToRoot();
}

export default function SavePage() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(true);
  const url = findUrl(text);

  useEffect(() => {
    // The address is only filled in, so the person sees what will be saved before it is.
    Clipboard.readText()
      .then((copied) => setText((typed) => typed || (findUrl(copied) ?? "")))
      .catch(() => undefined) // Nothing to fill in: the address can still be typed.
      .finally(() => setBusy(false));
  }, []);

  async function submit(target: Target) {
    if (!url || busy) return;
    setBusy(true);
    try {
      await save(url, target);
    } finally {
      setBusy(false);
    }
  }

  const item = (target: Target, title: string, icon: Icon) => (
    <List.Item
      title={title}
      subtitle={url}
      icon={icon}
      actions={
        <ActionPanel>
          <Action title={title} icon={icon} onAction={() => submit(target)} />
          <PreferencesAction />
        </ActionPanel>
      }
    />
  );

  return (
    <List
      isLoading={busy}
      filtering={false}
      searchText={text}
      onSearchTextChange={setText}
      searchBarPlaceholder="Paste or type a web address"
    >
      {url ? (
        <>
          {item("later", "Save to Later", Icon.Clock)}
          {item("memory", "Keep in Memory", Icon.Bookmark)}
        </>
      ) : (
        <List.EmptyView
          icon={Icon.Link}
          title={text ? "This is not a web address" : "No web address in the clipboard"}
          description="Paste or type the address of the page to save."
        />
      )}
    </List>
  );
}
