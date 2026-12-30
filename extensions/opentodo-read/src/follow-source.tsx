import { Action, ActionPanel, Form, Icon, LaunchProps, popToRoot } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { run } from "./components/common";
import { readApi } from "./connections";
import { findUrl } from "./lib/format";
import type { SourcePreview } from "./lib/read";

export default function FollowSource(props: Partial<LaunchProps<{ arguments: Arguments.FollowSource }>>) {
  const [address, setAddress] = useState(props.arguments?.url ?? "");
  const [preview, setPreview] = useState<SourcePreview>();
  const [folder, setFolder] = useState("");
  const [busy, setBusy] = useState(false);

  // Counts up with every preview and every edit, so that an answer for an older address is dropped.
  const latest = useRef(0);

  async function load() {
    // Handles such as @name@server have no scheme: the server understands them as they are.
    const url = address.trim().startsWith("@") ? address.trim() : (findUrl(address) ?? address.trim());
    if (!url) return;
    const request = ++latest.current;
    setBusy(true);
    const outcome = await run("Looking for a feed", () => readApi().previewSource(url), "Found");
    if (request !== latest.current) return void outcome.toast.hide();
    setBusy(false);
    if (!outcome.ok) return;
    setPreview(outcome.result);
    setFolder(outcome.result.folder ?? "");
  }

  useEffect(() => {
    if (address) load();
  }, []);

  async function follow(values: { list?: string }) {
    if (!preview || busy) return;
    setBusy(true);
    const source = { url: preview.url || address.trim(), folder: folder.trim(), list: values.list || undefined };
    const outcome = await run(
      "Following",
      () => readApi().follow(source),
      (s) => `Following ${s.name}`,
    );
    setBusy(false);
    if (outcome.ok) await popToRoot();
  }

  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          {preview && !preview.following ? (
            <Action.SubmitForm title="Follow" icon={Icon.Plus} onSubmit={follow} />
          ) : (
            <Action title="Preview" icon={Icon.Eye} onAction={load} />
          )}
          {preview && <Action title="Preview Again" icon={Icon.Eye} onAction={load} />}
        </ActionPanel>
      }
    >
      <Form.TextField
        id="address"
        title="Address"
        placeholder="https://example.com or @name@mastodon.example"
        value={address}
        onChange={(value) => {
          if (value === address) return;
          latest.current++;
          setAddress(value);
          setPreview(undefined);
          setBusy(false);
        }}
      />
      {preview && (
        <>
          <Form.Separator />
          <Form.Description title="Source" text={preview.title} />
          {preview.description && <Form.Description title="About" text={preview.description} />}
          {preview.following && <Form.Description title="Status" text="You already follow this source." />}
          <Form.Description title="Pace" text={`About ${preview.perDay.toFixed(1)} articles a day`} />
          <Form.Description
            title="Latest"
            text={preview.articles
              .slice(0, 5)
              .map((article) => `• ${article.title}`)
              .join("\n")}
          />
          {preview.lists && preview.lists.length > 0 && (
            <Form.Dropdown
              id="list"
              title="Article List"
              info="The page has no feed. Choose the list with its articles."
            >
              {preview.lists.map(({ list, count, articles }) => (
                <Form.Dropdown.Item key={list} value={list} title={`${count} links: ${articles[0]?.title ?? list}`} />
              ))}
            </Form.Dropdown>
          )}
          <Form.TextField id="folder" title="Folder" placeholder="News" value={folder} onChange={setFolder} />
        </>
      )}
    </Form>
  );
}
