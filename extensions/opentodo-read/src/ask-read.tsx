import { Action, ActionPanel, Detail, Icon, LaunchProps } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ArticleDetail } from "./components/article";
import { PreferencesAction } from "./components/common";
import { readApi } from "./connections";
import { escapeMarkdown, withoutPictures } from "./lib/format";
import { errorMessage } from "./lib/http";
import { KeptDetail } from "./search-memory";

export default function AskRead(props: LaunchProps<{ arguments: Arguments.AskRead }>) {
  const { question, scope } = props.arguments;
  const memory = scope === "memory";
  const { data, isLoading, error, revalidate } = usePromise(
    async (words: string, inMemory: boolean) => {
      if (!inMemory) return readApi().ask(words);
      const known = await readApi().askMemory(words);
      const found = known.kept.map((kept, i) => ({ id: kept.id, n: i + 1, title: kept.title, source: kept.source }));
      const answer = known.answer ?? `${known.kept.length} kept articles match. The AI gave no answer.`;
      return { answer, sources: known.cited ?? found };
    },
    [question, memory],
  );
  const sources = data?.sources ?? [];
  const cited = sources.map((s) => `${s.n}. ${escapeMarkdown(s.title)} – _${escapeMarkdown(s.source)}_`).join("\n");
  const body = data
    ? `${withoutPictures(data.answer)}${cited ? `\n\n## Sources\n\n${cited}` : ""}`
    : error
      ? errorMessage(error)
      : "Asking the AI of your server…";
  return (
    <Detail
      isLoading={isLoading}
      markdown={`# ${escapeMarkdown(question)}\n\n${body}`}
      actions={
        <ActionPanel>
          {data && <Action.CopyToClipboard title="Copy Answer" content={data.answer} />}
          <ActionPanel.Section title="Sources">
            {sources.map((source) => (
              <Action.Push
                key={source.n}
                title={`${source.n}. ${source.title}`}
                icon={Icon.Book}
                target={memory ? <KeptDetail id={source.id} /> : <ArticleDetail id={source.id} />}
              />
            ))}
          </ActionPanel.Section>
          <Action title="Ask Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
          <PreferencesAction />
        </ActionPanel>
      }
    />
  );
}
