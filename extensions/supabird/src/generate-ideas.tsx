import { Action, ActionPanel, Form, Icon, List, Toast, showToast, useNavigation } from "@raycast/api";
import { useEffect, useState } from "react";
import { SocialSet, api, errorMessage, listSocialSets, waitForJob } from "./api";
import PostForm from "./post-form";

type Idea = { id: string; content: string };
type Values = { source: string; creators: string; count: string; instructions: string; socialSet?: string };

function Ideas({ ideas }: { ideas: Idea[] }) {
  const { push } = useNavigation();
  return (
    <List isShowingDetail navigationTitle="Post Ideas" searchBarPlaceholder="Search ideas…">
      {ideas.map((idea, index) => (
        <List.Item
          key={idea.id}
          title={`Idea ${index + 1}`}
          detail={<List.Item.Detail markdown={idea.content} />}
          actions={
            <ActionPanel>
              <Action
                title="Schedule This Idea"
                icon={Icon.Calendar}
                onAction={() => push(<PostForm initialText={idea.content} />)}
              />
              <Action.CopyToClipboard title="Copy Idea" content={idea.content} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

export default function Command() {
  const { push } = useNavigation();
  const [sets, setSets] = useState<SocialSet[]>([]);
  const [source, setSource] = useState("creator");
  const [isLoading, setIsLoading] = useState(true);
  const [creatorsError, setCreatorsError] = useState<string | undefined>();

  useEffect(() => {
    listSocialSets()
      .then(setSets)
      .catch((error) =>
        showToast({ style: Toast.Style.Failure, title: "Could not load your accounts", message: errorMessage(error) }),
      )
      .finally(() => setIsLoading(false));
  }, []);

  async function submit(values: Values) {
    const creators = (values.creators ?? "")
      .split(/[\s,]+/)
      .map((name) => name.replace(/^@/, "").trim())
      .filter(Boolean);
    if (values.source === "creator" && creators.length === 0) {
      setCreatorsError("Name at least one creator");
      return;
    }
    if (creators.length > 10) {
      setCreatorsError("Use 10 creators or fewer");
      return;
    }

    const body: Record<string, unknown> = {
      writing_style: values.source === "creator" ? "creators" : "myStyle",
      idea_source: values.source,
      number_of_posts: Number(values.count),
      social_set: values.socialSet || undefined,
    };
    if (values.source === "creator") body.creators = creators;
    if (values.instructions.trim()) body.instructions = values.instructions.trim();

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Generating ideas",
      message: "This can take a minute or two",
    });
    try {
      const { data } = await api<{ job_id: string }>("POST", "/ideas", { body });
      const job = await waitForJob<unknown>(data.job_id, 180000);
      if (job.status === "failed" || !job.posts) throw new Error(job.error ?? "SupaBird could not generate ideas");
      toast.style = Toast.Style.Success;
      toast.title = `${job.posts.length} ideas ready`;
      toast.message = "Also saved in SupaBird";
      push(<Ideas ideas={job.posts} />);
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not generate ideas";
      toast.message = errorMessage(error);
    }
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Generate Ideas" icon={Icon.Stars} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="source" title="Ideas From" value={source} onChange={setSource}>
        <Form.Dropdown.Item value="creator" title="Creators You Name" />
        <Form.Dropdown.Item value="user" title="Your Own Posts" />
      </Form.Dropdown>
      {source === "creator" && (
        <Form.TextField
          id="creators"
          title="Creators"
          placeholder="levelsio, naval"
          info="X usernames, separated by commas. Up to 10."
          error={creatorsError}
          onChange={() => setCreatorsError(undefined)}
        />
      )}
      <Form.Dropdown id="count" title="Number of Ideas" defaultValue="10">
        {["5", "10", "15", "20"].map((count) => (
          <Form.Dropdown.Item key={count} value={count} title={count} />
        ))}
      </Form.Dropdown>
      <Form.TextArea id="instructions" title="Instructions" placeholder="Topics, tone, length (optional)" />
      {sets.length > 1 && (
        <Form.Dropdown
          id="socialSet"
          title="Account"
          defaultValue={sets.find((set) => set.is_default)?.id ?? sets[0].id}
        >
          {sets.map((set) => (
            <Form.Dropdown.Item key={set.id} value={set.id} title={set.name} />
          ))}
        </Form.Dropdown>
      )}
    </Form>
  );
}
