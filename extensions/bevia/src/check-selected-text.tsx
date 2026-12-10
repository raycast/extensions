// Check Selected Text: what the person's World holds near the selected words, and the disagreements it already
// holds. Bevia does not judge whether any of it backs the words up, and this command never says it does.

import { Detail, getSelectedText, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { Found } from "./lib/found";
import { Gate, TextForm } from "./lib/gate";
import type { Linked } from "./lib/link";

function Check({ link, text }: { link: Linked; text: string }) {
  return (
    <Found
      link={link}
      door={{ name: "bevia_check", field: "claim" }}
      words={text}
      heading="Check"
      nearTitle="In your World near this"
      nearNote="Bevia doesn't judge whether these agree with it or not. That is yours to read."
      nothing="Nothing in your World was found near this."
    />
  );
}

async function selection(): Promise<string> {
  try {
    return (await getSelectedText()).trim();
  } catch {
    return "";
  }
}

function Start({ link }: { link: Linked }) {
  const { push } = useNavigation();
  const { data, isLoading } = usePromise(selection);
  if (isLoading || data === undefined) return <Detail isLoading markdown="" />;
  if (data) return <Check link={link} text={data} />;
  return (
    <TextForm
      title="Text to Check"
      placeholder="No text is selected. Type or paste the sentence to check."
      submit="Check"
      onSubmit={(t) => push(<Check link={link} text={t} />)}
    />
  );
}

export default function Command() {
  return <Gate>{(link) => <Start link={link} />}</Gate>;
}
