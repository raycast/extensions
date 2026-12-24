import { Action, ActionPanel, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { call } from "./bearing";
import { coach, markdown, Message } from "./coach";

const starters = ["What am I doing wrong?", "Show my week in charts", "Plan my day", "What should I drop?"];

export default function AskCoach() {
  const { data, isLoading, error, revalidate, mutate } = useCachedPromise(() => coach(), [], {
    keepPreviousData: true,
  });
  const [text, setText] = useState("");
  const [asked, setAsked] = useState<string>();
  const [selected, setSelected] = useState<string>();
  const busy = useRef(false);

  // Each reply with the question before it, newest first.
  const messages = data ?? [];
  const turns = messages
    .flatMap((m, i) =>
      m.role === "assistant"
        ? [{ reply: m, question: messages[i - 1]?.role === "user" ? messages[i - 1].text : undefined }]
        : [],
    )
    .reverse();

  const ask = async (message: string) => {
    if (busy.current || !message.trim()) return;
    busy.current = true;
    setText("");
    setAsked(message);
    setSelected("asked");
    const toast = await showToast({ style: Toast.Style.Animated, title: "Your coach is thinking…" });
    try {
      const [reply] = await coach({ message });
      const question: Message = {
        id: `q${reply.id}`,
        role: "user",
        text: message,
        svgs: [],
        actions: [],
        applied: false,
      };
      await mutate(Promise.resolve(), {
        optimisticUpdate: (d) => [...(d ?? []), question, reply],
        shouldRevalidateAfter: false,
      });
      setSelected(reply.id);
      await toast.hide();
    } catch (e) {
      setText(message); // so it can be sent again
      await showFailureToast(e, { title: "Your coach couldn't answer" });
    } finally {
      busy.current = false;
      setAsked(undefined);
    }
  };

  const apply = async (m: Message) => {
    if (busy.current) return;
    busy.current = true;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Applying changes" });
    try {
      await mutate(call("apply_coach", { id: m.id }), {
        optimisticUpdate: (d) => (d ?? []).map((x) => (x.id === m.id ? { ...x, applied: true } : x)),
      });
      toast.style = Toast.Style.Success;
      toast.title = "Changes applied";
    } catch (e) {
      await showFailureToast(e, { title: "Couldn't apply the changes" });
    } finally {
      busy.current = false;
    }
  };

  const actions = (m?: Message) => (
    <ActionPanel>
      {text.trim() && <Action title="Ask Coach" icon={Icon.SpeechBubble} onAction={() => ask(text)} />}
      {m && m.actions.length > 0 && !m.applied && (
        <Action title="Apply Changes" icon={Icon.CheckCircle} onAction={() => apply(m)} />
      )}
      {m && <Action.CopyToClipboard title="Copy Reply" content={m.text} shortcut={Keyboard.Shortcut.Common.Copy} />}
      <Action.Open
        title="Open Bearing"
        target="bearing://today"
        icon={Icon.AppWindow}
        shortcut={Keyboard.Shortcut.Common.Open}
      />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    </ActionPanel>
  );
  const changes = (m: Message) =>
    m.actions.length
      ? `\n\n---\n\n**${m.applied ? "Applied" : "Suggested changes"}**\n\n${m.actions.map((a) => `- ${a}`).join("\n")}`
      : "";

  return (
    <List
      isLoading={isLoading || !!asked}
      isShowingDetail={turns.length > 0 || !!asked}
      filtering={false}
      searchText={text}
      onSearchTextChange={setText}
      searchBarPlaceholder="Ask your coach anything, then press Enter"
      selectedItemId={selected}
      onSelectionChange={(id) => setSelected(id ?? undefined)}
    >
      {asked && (
        <List.Item id="asked" title={asked} icon={Icon.Ellipsis} detail={<List.Item.Detail markdown="Thinking…" />} />
      )}
      {turns.map(({ reply: m, question }) => (
        <List.Item
          key={m.id}
          id={m.id}
          title={question ?? "Morning brief"}
          icon={m.actions.length && !m.applied ? Icon.Calendar : Icon.SpeechBubble}
          detail={<List.Item.Detail markdown={markdown(m) + changes(m)} />}
          actions={actions(m)}
        />
      ))}
      {!turns.length &&
        !asked &&
        !isLoading &&
        !error &&
        (text.trim() ? [text] : starters).map((s) => (
          <List.Item
            key={s}
            title={s}
            icon={Icon.SpeechBubble}
            actions={
              <ActionPanel>
                <Action title="Ask Coach" icon={Icon.SpeechBubble} onAction={() => ask(s)} />
              </ActionPanel>
            }
          />
        ))}
      {error && !turns.length && (
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't reach your coach"
          description={error.message}
          actions={actions()}
        />
      )}
    </List>
  );
}
