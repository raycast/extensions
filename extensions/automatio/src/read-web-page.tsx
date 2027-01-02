import { Action, ActionPanel, Clipboard, Form, Icon, type LaunchProps, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useEffect } from "react";
import { toWebAddress } from "./lib/client";
import { PageView } from "./lib/page-view";

export default function Command({ arguments: args, fallbackText }: LaunchProps<{ arguments: Arguments.ReadWebPage }>) {
  const typed = args.url || fallbackText;
  const url = toWebAddress(typed);
  return url ? <PageView url={url} /> : <AddressForm typed={typed} />;
}

function AddressForm({ typed }: { typed?: string }) {
  const { push } = useNavigation();
  const { handleSubmit, itemProps, setValue } = useForm<{ url: string }>({
    initialValues: { url: typed ?? "" },
    validation: {
      url: (value) => (toWebAddress(value) ? undefined : "Enter a web address, for example example.com/article"),
    },
    onSubmit(values) {
      const url = toWebAddress(values.url);
      if (url) push(<PageView url={url} navigationTitle="Web Page" />);
    },
  });

  // A copied link is filled in, and read only when the user presses Return.
  useEffect(() => {
    if (typed) return;
    Clipboard.readText()
      .then((text) => {
        if (text && /^https?:\/\//i.test(text.trim()) && toWebAddress(text)) setValue("url", text.trim());
      })
      .catch(() => undefined); // The field simply stays empty.
  }, []);

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Read Page" icon={Icon.Book} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField {...itemProps.url} title="Web Address" placeholder="https://example.com/article" />
    </Form>
  );
}
