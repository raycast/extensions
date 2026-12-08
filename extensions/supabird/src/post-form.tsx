import { Action, ActionPanel, Form, Icon, Toast, openExtensionPreferences, showToast } from "@raycast/api";
import { useEffect, useState } from "react";
import { NETWORK_LABELS, SocialSet, SupaBirdError, api, errorMessage, listSocialSets, waitForJob } from "./api";

type PostResponse = { id: string; status: string; scheduled_at?: string };
type Values = { text: string; networks: string[]; when: string; date: Date | null };

const TEXT_NETWORKS = ["x", "linkedin", "threads", "bluesky"];

function postableNetworks(set: SocialSet | undefined): string[] {
  if (!set) return [];
  const networks = set.socials
    .filter((social) => !social.needs_reconnect && TEXT_NETWORKS.includes(social.network))
    .map((social) => social.network);
  return [...new Set(networks)];
}

export default function PostForm({ initialText = "" }: { initialText?: string }) {
  const [sets, setSets] = useState<SocialSet[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedSet, setSelectedSet] = useState<string>("");
  const [when, setWhen] = useState("next_slot");
  const [textError, setTextError] = useState<string | undefined>();

  useEffect(() => {
    (async () => {
      try {
        const loaded = await listSocialSets();
        setSets(loaded);
        setSelectedSet((loaded.find((set) => set.is_default) ?? loaded[0])?.id ?? "");
      } catch (error) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Could not load your accounts",
          message: errorMessage(error),
          primaryAction:
            error instanceof SupaBirdError && error.status === 401
              ? { title: "Open Extension Preferences", onAction: openExtensionPreferences }
              : undefined,
        });
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  const currentSet = sets.find((set) => set.id === selectedSet);
  const networks = postableNetworks(currentSet);

  async function submit(values: Values) {
    if (!values.text.trim()) {
      setTextError("Write something to post");
      return;
    }
    if (values.networks.length === 0) {
      await showToast({ style: Toast.Style.Failure, title: "Pick at least one network" });
      return;
    }
    if (values.when === "scheduled" && (!values.date || values.date.getTime() <= Date.now())) {
      await showToast({ style: Toast.Style.Failure, title: "Pick a time in the future" });
      return;
    }

    const body: Record<string, unknown> = {
      text: values.text,
      networks: values.networks,
      social_set: currentSet?.id,
    };
    if (values.when === "next_slot") body.next_slot = true;
    if (values.when === "now") body.post_now = true;
    if (values.when === "scheduled" && values.date) body.scheduled_at = values.date.toISOString();

    const toast = await showToast({ style: Toast.Style.Animated, title: "Sending to SupaBird" });
    try {
      const { status, data } = await api<PostResponse & { job_id?: string }>("POST", "/posts", { body });
      let created: PostResponse = data;
      if (status === 202 && data.job_id) {
        const job = await waitForJob<PostResponse>(data.job_id, 60000);
        if (job.status === "failed" || !job.result || (job.http_status ?? 201) >= 400) {
          throw new Error(job.error ?? "SupaBird could not create the post");
        }
        created = job.result;
      }
      toast.style = Toast.Style.Success;
      toast.title = values.when === "now" ? "Posting now" : "Post scheduled";
      toast.message = created.scheduled_at ? new Date(created.scheduled_at).toLocaleString() : undefined;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not schedule the post";
      toast.message = errorMessage(error);
    }
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={when === "now" ? "Post Now" : "Schedule Post"}
            icon={Icon.Calendar}
            onSubmit={submit}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="text"
        title="Post"
        placeholder="What do you want to post?"
        defaultValue={initialText}
        error={textError}
        onChange={() => setTextError(undefined)}
      />
      {sets.length > 1 && (
        <Form.Dropdown id="socialSet" title="Account" value={selectedSet} onChange={setSelectedSet}>
          {sets.map((set) => (
            <Form.Dropdown.Item key={set.id} value={set.id} title={set.name} />
          ))}
        </Form.Dropdown>
      )}
      <Form.TagPicker
        id="networks"
        title="Networks"
        key={selectedSet}
        defaultValue={networks.includes("x") ? ["x"] : networks.slice(0, 1)}
      >
        {networks.map((network) => (
          <Form.TagPicker.Item key={network} value={network} title={NETWORK_LABELS[network]} />
        ))}
      </Form.TagPicker>
      <Form.Dropdown id="when" title="When" value={when} onChange={setWhen}>
        <Form.Dropdown.Item value="next_slot" title="Next Free Posting Slot" />
        <Form.Dropdown.Item value="scheduled" title="At a Specific Time" />
        <Form.Dropdown.Item value="now" title="Post Now" />
      </Form.Dropdown>
      {when === "scheduled" && <Form.DatePicker id="date" title="Time" min={new Date()} />}
      <Form.Description text="Instagram and TikTok posts need media, which this extension does not send. Use SupaBird for those." />
    </Form>
  );
}
