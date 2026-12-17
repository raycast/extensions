import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { useRef, useState } from "react";
import { Session, Tab } from "./lib/model";
import { copyError } from "./lib/setup";
import { rex } from "./lib/rex";

// Rex refuses a longer label
const MAX = 128;

/** Renames a tab, on whichever host its session is */
export function TabForm({ session, tab }: { session: Session; tab: Tab }) {
  const { pop } = useNavigation();
  const busy = useRef(false);
  const [isLoading, setLoading] = useState(false);
  const { handleSubmit, itemProps } = useForm<{ name: string }>({
    initialValues: { name: tab.name },
    validation: {
      name: (name) => {
        const label = name?.trim() ?? "";
        if (!label) return "A tab needs a name";
        if ([...label].length > MAX) return `At most ${MAX} characters`;
      },
    },
    async onSubmit({ name }) {
      if (busy.current) return;
      busy.current = true;
      setLoading(true);
      try {
        await rex(session.host, ["window", "rename", tab.id, name.trim(), "-s", session.id]);
        pop();
      } catch (error) {
        busy.current = false;
        setLoading(false);
        await showFailureToast(error, { title: "Couldn't Rename the Tab", primaryAction: copyError(error) });
      }
    },
  });

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={`Rename ${tab.name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Rename Tab" icon={Icon.Pencil} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Name" placeholder="Tab name" {...itemProps.name} />
    </Form>
  );
}
