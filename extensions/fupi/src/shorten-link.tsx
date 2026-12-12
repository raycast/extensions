import { randomUUID } from "node:crypto";
import { openCommand } from "./launch";
import {
  Action,
  ActionPanel,
  Clipboard,
  Form,
  Icon,
  Keyboard,
  LaunchProps,
  open,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, useCachedPromise, useForm } from "@raycast/utils";
import { useEffect, useState } from "react";
import { APP_URL, createLink, findUrl, linkPage, listDomains } from "./api";
import { findSourceUrl, SOURCE_LABEL } from "./source";
import { handOff, needsWebApp } from "./quick";
import { withAccessToken } from "@raycast/utils";
import { fupiAuth } from "./auth";

interface Values {
  url: string;
  domain: string;
  key: string;
  note: string;
}

const KEY_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

function Command(props: LaunchProps<{ arguments: Arguments.ShortenLink }>) {
  const args = props.arguments;
  const [found, setFound] = useState<string>();
  const { data: domains, isLoading } = useCachedPromise(listDomains, [], {
    onError: (e) => {
      showFailureToast(e, { title: "Could not load your domains" });
    },
  });
  const active = (domains ?? []).filter((d) => d.status === "active");

  // One key per submission, kept for its retries.
  async function shorten(values: Values, idempotencyKey = randomUUID()) {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Shortening...",
    });
    try {
      const link = await createLink(
        {
          url: values.url.trim(),
          domain: values.domain || undefined,
          key: values.key.trim() || undefined,
          note: values.note.trim() || undefined,
        },
        idempotencyKey,
      );
      await Clipboard.copy(link.short_url);
      reset({ url: "", domain: values.domain, key: "", note: "" });
      setFound(undefined);
      toast.style = Toast.Style.Success;
      toast.title = "Copied short link";
      toast.message = link.short_url;
      toast.primaryAction = {
        title: "Open Link in Fupi",
        shortcut: Keyboard.Shortcut.Common.Open,
        onAction: () => open(linkPage(link)),
      };
      toast.secondaryAction = {
        title: "Search Links",
        shortcut: {
          macOS: { modifiers: ["cmd"], key: "l" },
          Windows: { modifiers: ["ctrl"], key: "l" },
        },
        onAction: () => openCommand("search-links", "Search Links"),
      };
    } catch (e) {
      if (needsWebApp(e, { url: values.url, key: values.key.trim() })) {
        toast.hide();
        await handOff(values.url.trim());
        return;
      }
      const failure = await showFailureToast(e, {
        title: "Could not shorten the link",
      });
      // The form keeps its values on failure, so Retry sends the same request again.
      failure.primaryAction = {
        title: "Retry",
        shortcut: Keyboard.Shortcut.Common.Refresh,
        onAction: (t) => {
          t.hide();
          shorten(values, idempotencyKey);
        },
      };
    }
  }

  const { handleSubmit, itemProps, setValue, reset } = useForm<Values>({
    initialValues: {
      url: args.url?.trim() ?? "",
      key: args.key?.trim() ?? "",
    },
    onSubmit: shorten,
    validation: {
      url: (v) =>
        findUrl(v) === v?.trim()
          ? undefined
          : "Enter a full http or https address",
      key: (v) =>
        !v || KEY_RE.test(v.trim())
          ? undefined
          : "Lowercase letters, numbers and dashes, not starting or ending with a dash",
    },
  });

  // With no address given, start from the selection, the clipboard or the browser tab.
  useEffect(() => {
    if (args.url?.trim()) return;
    findSourceUrl().then((r) => {
      if (!r) return;
      setValue("url", r.url);
      setFound(SOURCE_LABEL[r.source]);
    });
  }, []);

  return (
    <Form
      isLoading={isLoading}
      searchBarAccessory={
        <Form.LinkAccessory text="Dashboard" target={APP_URL} />
      }
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Shorten and Copy"
            icon={Icon.Link}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        title="Destination"
        placeholder="https://example.com/a/long/address"
        info={found ? `Filled in from ${found}.` : undefined}
        {...itemProps.url}
      />
      <Form.Dropdown title="Domain" {...itemProps.domain}>
        {active.map((d) => (
          <Form.Dropdown.Item
            key={d.id}
            value={d.hostname}
            title={d.hostname}
            icon={d.kind === "custom" ? Icon.Globe : Icon.Link}
          />
        ))}
      </Form.Dropdown>
      <Form.TextField
        title="Ending"
        placeholder="Leave blank for a random one"
        info="The part after the slash. Choosing it is part of the paid plan."
        {...itemProps.key}
      />
      <Form.TextArea
        title="Note"
        placeholder="Only you see this"
        {...itemProps.note}
      />
    </Form>
  );
}

export default withAccessToken(fupiAuth)(Command);
