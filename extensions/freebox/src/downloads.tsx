import { Action, ActionPanel, Form, Icon, Keyboard, List, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import { useState } from "react";
import { request } from "./client";

interface Download {
  id: number;
  name: string;
  status: string;
  rx_pct?: number;
}

function AddDownload({ refresh }: { refresh: () => void }) {
  const { pop } = useNavigation();
  const [pending, setPending] = useState(false);
  const { handleSubmit, itemProps } = useForm<{ url: string }>({
    validation: {
      url: (value) => {
        const url = value?.trim();
        if (!url || !URL.canParse(url) || !["http:", "https:"].includes(new URL(url).protocol)) {
          return "Enter an HTTP or HTTPS URL.";
        }
      },
    },
    onSubmit: submit,
  });

  async function submit({ url }: { url: string }) {
    if (pending) return;
    setPending(true);
    try {
      const body = new FormData();
      body.set("download_url", url.trim());
      await request("/downloads/add", "POST", body);
      await showToast({ style: Toast.Style.Success, title: "Download Added" });
      refresh();
      pop();
    } catch (error) {
      setPending(false);
      await showFailureToast(error, { title: "Could Not Add Download" });
    }
  }

  return (
    <Form
      isLoading={pending}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Download" icon={Icon.Download} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField {...itemProps.url} title="URL" placeholder="https://example.com/file.zip" />
      <Form.Description text="The Freebox will save the file to its default download folder." />
    </Form>
  );
}

export default function Downloads() {
  const { data, isLoading, error, revalidate } = usePromise(() => request<Download[]>("/downloads/"));
  const [pending, setPending] = useState(false);

  async function changeStatus(id: number, status: "downloading" | "stopped") {
    if (pending) return;
    setPending(true);
    try {
      await request(`/downloads/${id}`, "PUT", { status });
      revalidate();
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Update Download" });
    } finally {
      setPending(false);
    }
  }

  function actions(item?: Download) {
    return (
      <ActionPanel>
        {item?.status === "stopped" && (
          <Action title="Resume Download" icon={Icon.Play} onAction={() => changeStatus(item.id, "downloading")} />
        )}
        {item && ["downloading", "queued", "seeding"].includes(item.status) && (
          <Action title="Pause Download" icon={Icon.Pause} onAction={() => changeStatus(item.id, "stopped")} />
        )}
        <Action.Push
          title="Add Download"
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.New}
          target={<AddDownload refresh={revalidate} />}
        />
        <Action
          title="Refresh Downloads"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={revalidate}
        />
      </ActionPanel>
    );
  }

  return (
    <List isLoading={isLoading || pending} searchBarPlaceholder="Search downloads…">
      {!data?.length && !isLoading && (
        <List.EmptyView
          icon={Icon.Download}
          title={error ? "Downloads Unavailable" : "No Downloads"}
          description={error?.message ?? "Add a download from a URL."}
          actions={actions()}
        />
      )}
      {data?.map((item) => (
        <List.Item
          key={item.id}
          icon={item.status === "stopped" ? Icon.Pause : Icon.Download}
          title={item.name || `Download #${item.id}`}
          accessories={[
            { text: item.rx_pct === undefined ? undefined : `${Math.floor(item.rx_pct / 100)}%` },
            { tag: item.status },
          ]}
          actions={actions(item)}
        />
      ))}
    </List>
  );
}
