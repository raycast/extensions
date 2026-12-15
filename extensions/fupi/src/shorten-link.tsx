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
import { useEffect, useRef, useState } from "react";
import {
  APP_URL,
  createLink,
  findUrl,
  linkPage,
  listDomains,
  listTags,
} from "./api";
import { findSourceUrl, SOURCE_LABEL } from "./source";
import { handOff, needsWebApp } from "./quick";
import { withAccessToken } from "@raycast/utils";
import { fupiAuth } from "./auth";
import {
  lastTags,
  mergeTags,
  parseTags,
  rememberTags,
  tagProblem,
} from "./tags";
import { SwitchWorkspaceAction, useWorkspaces } from "./workspaces";

interface Values {
  url: string;
  domain: string;
  key: string;
  note: string;
  tags: string[];
  newTags: string;
}

const KEY_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

function Command(props: LaunchProps<{ arguments: Arguments.ShortenLink }>) {
  const args = props.arguments;
  const [found, setFound] = useState<string>();
  const ws = useWorkspaces(() => {
    setValue("domain", "");
    tagsTouched.current = false;
  });
  const wsId = ws.current?.id ?? "";
  const { data: domains, isLoading } = useCachedPromise(listDomains, [wsId], {
    keepPreviousData: true,
    failureToastOptions: { title: "Could not load your domains" },
  });
  const { data: tagList, isLoading: tagsLoading } = useCachedPromise(
    listTags,
    [wsId],
    {
      keepPreviousData: true,
      failureToastOptions: { title: "Could not load your tags" },
    },
  );
  const active = (domains ?? []).filter((d) => d.status === "active");
  // Once the person picks or types tags, stop filling them in for them.
  const tagsTouched = useRef(false);

  // One key per submission, kept for its retries.
  async function shorten(values: Values, idempotencyKey = randomUUID()) {
    if (ws.switching) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Switching workspace",
        message: "Shorten again once the switch is done.",
      });
      return;
    }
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
          tags: mergeTags(values.tags, parseTags(values.newTags)),
        },
        idempotencyKey,
        // Made in the workspace the form shows, whatever happens meanwhile.
        wsId,
      );
      await Clipboard.copy(link.short_url);
      await rememberTags(link.domain, link.tags ?? []);
      // The next link on this domain starts with the same tags.
      tagsTouched.current = false;
      reset({
        url: "",
        domain: values.domain,
        key: "",
        note: "",
        tags: link.tags ?? [],
        newTags: "",
      });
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

  const { handleSubmit, itemProps, setValue, reset, values } = useForm<Values>({
    initialValues: {
      url: args.url?.trim() ?? "",
      key: args.key?.trim() ?? "",
      tags: [],
      newTags: "",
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
      newTags: (v): string | undefined =>
        tagProblem(mergeTags(values.tags, parseTags(v))),
    },
  });

  // Start each domain with the tags last used on it, as long as the workspace
  // still has them (fupi.to is shared, and tags belong to a workspace).
  const domain = values.domain || active[0]?.hostname;
  useEffect(() => {
    if (!domain || !tagList || tagsTouched.current) return;
    lastTags(domain).then((saved) => {
      if (tagsTouched.current) return;
      const known = new Map(tagList.map((t) => [t.name.toLowerCase(), t.name]));
      setValue(
        "tags",
        saved.flatMap((t) => known.get(t.toLowerCase()) ?? []),
      );
    });
  }, [domain, tagList]);

  // The picker lists the workspace's tags, plus any picked that it does not
  // have yet (just made with the link before this one).
  const tagNames = mergeTags(
    (tagList ?? []).map((t) => t.name),
    values.tags,
  );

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
      isLoading={isLoading || tagsLoading || ws.switching}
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
          <SwitchWorkspaceAction ws={ws} />
        </ActionPanel>
      }
    >
      {ws.currentName ? (
        <Form.Description
          title="Workspace"
          text={
            ws.viewOnly
              ? `${ws.currentName}. You can only view links here: switch workspace (⇧⌘W) to make one.`
              : ws.currentName
          }
        />
      ) : null}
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
      <Form.TagPicker
        title="Tags"
        placeholder="Private labels, like client: Acme"
        info="Starts with the tags you last used on this domain."
        {...itemProps.tags}
        onChange={(v) => {
          tagsTouched.current = true;
          itemProps.tags.onChange?.(v);
        }}
      >
        {tagNames.map((name) => (
          <Form.TagPicker.Item
            key={name.toLowerCase()}
            value={name}
            title={name}
            icon={Icon.Tag}
          />
        ))}
      </Form.TagPicker>
      <Form.TextField
        title="New Tags"
        placeholder="Separate with commas"
        info="Tags this workspace does not have yet. Up to 10 tags a link."
        {...itemProps.newTags}
        onChange={(v) => {
          tagsTouched.current = true;
          itemProps.newTags.onChange?.(v);
        }}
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
