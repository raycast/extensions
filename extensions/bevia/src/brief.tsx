// Brief Me: what the person's World already holds on a topic, before they start work on it.

import { type LaunchProps, useNavigation } from "@raycast/api";
import { Found } from "./lib/found";
import { Gate, TextForm } from "./lib/gate";
import type { Linked } from "./lib/link";

function Brief({ link, topic }: { link: Linked; topic: string }) {
  return (
    <Found
      link={link}
      door={{ name: "bevia_brief", field: "prompt" }}
      words={topic}
      heading="Brief"
      nearTitle="In your World on this"
      nearNote="Reached by the search. Read each before you rely on it."
      nothing="Nothing in your World was found for these words. Try different words."
    />
  );
}

function BriefForm({ link }: { link: Linked }) {
  const { push } = useNavigation();
  return (
    <TextForm
      title="Topic"
      placeholder="What you are about to work on, in a full sentence"
      submit="Brief Me"
      onSubmit={(t) => push(<Brief link={link} topic={t} />)}
    />
  );
}

export default function Command(props: LaunchProps<{ arguments: Arguments.Brief }>) {
  const topic = (props.arguments.topic ?? "").trim();
  return <Gate>{(link) => (topic ? <Brief link={link} topic={topic} /> : <BriefForm link={link} />)}</Gate>;
}
