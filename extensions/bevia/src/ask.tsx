// Ask Bevia: type a question, read Bevia's own answer as it wrote it, with each source and date.

import { Action, ActionPanel, Detail, Icon, Keyboard, type LaunchProps, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { Gate, isUnpaired, problemMd, TextForm, useReconnect } from "./lib/gate";
import { tool, type Linked } from "./lib/link";
import { askReply, linesMd, listMd, quoteMd, type AskReply } from "./lib/replies";

interface Picked {
  answers: unknown;
  chosen: unknown;
  attempts_used: number;
}

function answerMd(question: string, r: Extract<AskReply, { kind: "answer" }>): string {
  const parts = [quoteMd(question)];
  // Bevia's own written answer, as it is.
  if (r.answer) parts.push(r.answer);
  else if (r.noAnswer) parts.push(r.noAnswer);
  if (r.askBack) parts.push(`**Bevia asks:** ${r.askBack}`);
  if (r.cited.length > 0) {
    parts.push(
      r.answer
        ? `## From your World\n\n${listMd(r.cited)}`
        : `## What the search reached in your World\n\n*Reached by the search. Bevia doesn't judge whether these answer the question.*\n\n${listMd(r.cited)}`,
    );
  }
  if (r.general.length > 0) parts.push(`## General knowledge, not from your World\n\n${linesMd(r.general)}`);
  if (r.gaps.length > 0) parts.push(`## What Bevia couldn't find\n\n${linesMd(r.gaps)}`);
  if (r.sharper.length > 0) parts.push(`## Questions your World can answer\n\n${linesMd(r.sharper)}`);
  if (parts.length === 1) parts.push("Nothing was found for these words. Try asking with different words.");
  return parts.join("\n\n");
}

async function ask(
  link: Linked,
  question: string,
  picked?: Picked,
): Promise<{ md: string; reply?: AskReply; unpaired?: boolean }> {
  try {
    const reply = askReply(
      await tool(link, "bevia_ask", {
        question,
        // Raycast has no AI of its own to write the answer, so Bevia writes it, with the AI the person chose in Bevia.
        mode: "narrated",
        ...(picked ? { clarification_response: picked } : {}),
      }),
    );
    if (reply.kind === "unavailable") return { md: `${quoteMd(question)}\n\n${reply.reason}`, reply };
    if (reply.kind === "clarify") {
      const options = reply.choices.map((c) => `- ${c.label}`).join("\n");
      return { md: `${quoteMd(question)}\n\n**Bevia asks:** ${reply.question}\n\n${options}`, reply };
    }
    return { md: answerMd(question, reply), reply };
  } catch (e) {
    return { md: problemMd(e), unpaired: isUnpaired(e) };
  }
}

/** `title` is set only when this screen is pushed: at the command's root Raycast shows the command's own title. */
function Answer(props: { link: Linked; question: string; picked?: Picked; title?: string }) {
  const { question, picked } = props;
  const { push } = useNavigation();
  const { link, reconnect } = useReconnect(props.link);
  const { data, isLoading, revalidate } = usePromise(ask, [link, question, picked]);
  const reply = data?.reply;
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={props.title}
      markdown={data?.md ?? ""}
      actions={
        <ActionPanel>
          {data?.unpaired ? <Action title="Connect Again" icon={Icon.Link} onAction={reconnect} /> : null}
          {reply?.kind === "clarify"
            ? reply.choices.map((c, i) => (
                <Action
                  key={i}
                  title={c.label}
                  icon={Icon.ArrowRight}
                  onAction={() =>
                    push(
                      <Answer
                        link={link}
                        title="Ask Bevia"
                        question={question}
                        picked={{ answers: reply.id, chosen: c.value, attempts_used: reply.attemptsUsed }}
                      />,
                    )
                  }
                />
              ))
            : null}
          {reply?.kind === "answer" && data ? <Action.CopyToClipboard title="Copy Answer" content={data.md} /> : null}
          <Action
            title="Ask Another Question"
            icon={Icon.QuestionMark}
            shortcut={Keyboard.Shortcut.Common.New}
            onAction={() => push(<AskForm link={link} />)}
          />
          <Action title="Ask Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    />
  );
}

function AskForm({ link }: { link: Linked }) {
  const { push } = useNavigation();
  return (
    <TextForm
      title="Question"
      placeholder="What did I decide about…"
      submit="Ask Bevia"
      onSubmit={(q) => push(<Answer link={link} title="Ask Bevia" question={q} />)}
    />
  );
}

export default function Command(props: LaunchProps<{ arguments: Arguments.Ask }>) {
  const question = (props.arguments.question ?? "").trim();
  return <Gate>{(link) => (question ? <Answer link={link} question={question} /> : <AskForm link={link} />)}</Gate>;
}
