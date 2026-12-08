import { Action, ActionPanel, Detail, Icon, LaunchProps, openExtensionPreferences } from "@raycast/api"
import { usePromise } from "@raycast/utils"
import { client } from "./client"
import { Answer, answerMarkdown, citation, errorText } from "./format"

export default function Command(props: LaunchProps<{ arguments: Arguments.AskWikipedia }>) {
  const question = props.arguments.question.trim()
  const { data, isLoading, error } = usePromise(
    async (q: string) => (await client().answer(q)) as unknown as Answer,
    [question],
    { failureToastOptions: { title: "Couldn't ask WikiVectors" } }
  )

  if (error) {
    return (
      <Detail
        markdown={`# Couldn't get an answer\n\n${errorText(error)}`}
        actions={
          <ActionPanel>
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />
    )
  }

  const sources = data?.sources || []
  const first = sources[0]
  return (
    <Detail
      isLoading={isLoading}
      markdown={data ? answerMarkdown(question, data) : `Asking Wikipedia: _${question}_`}
      metadata={
        sources.length ? (
          <Detail.Metadata>
            {sources.map((s, i) => (
              <Detail.Metadata.Link
                key={s.permalink + i}
                title={`[${s.ref ?? i + 1}]`}
                text={s.section ? `${s.title} › ${s.section}` : s.title}
                target={s.permalink}
              />
            ))}
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        data ? (
          <ActionPanel>
            {data.answered && data.answer ? (
              <Action.CopyToClipboard
                title="Copy Answer"
                content={[data.answer, data.detail].filter(Boolean).join("\n\n")}
              />
            ) : null}
            {first ? <Action.OpenInBrowser title="Open First Source" url={first.permalink} /> : null}
            {first ? <Action.CopyToClipboard title="Copy First Source with Credit" content={citation(first)} /> : null}
            <Action.OpenInBrowser
              title="Search Wikipedia for Question"
              icon={Icon.MagnifyingGlass}
              url={`https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(question)}`}
            />
          </ActionPanel>
        ) : undefined
      }
    />
  )
}
