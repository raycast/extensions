import { Form, LaunchProps } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ComposeForm } from "./components/ComposeForm";
import * as bloop from "./lib/bloop";
import type { ComposeContext } from "./lib/links";
import type { Email } from "./lib/types";

/** A new email, or, opened from a Reply or Forward link in an email, a reply or a forward. */
export default function ComposeEmail(props: LaunchProps<{ launchContext?: ComposeContext }>) {
  const context = props.launchContext;
  return context?.id && context.mode ? <Respond context={context} /> : <ComposeForm mode="new" />;
}

function Respond({ context }: { context: ComposeContext }) {
  const { data: full, error } = usePromise(bloop.readEmail, [context.id]);
  if (error) return <ComposeForm mode="new" />;
  if (!full) return <Form isLoading />;
  const email: Email = { ...full, preview: full.text.slice(0, 240) };
  return <ComposeForm mode={context.mode} email={email} />;
}
