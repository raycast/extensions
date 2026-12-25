import {
  Action,
  ActionPanel,
  Form,
  Icon,
  Toast,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useRef, useState } from "react";
import { generate } from "./api";
import { Result } from "./result";

// Options the happy-wan model accepts (see GET /v1/models).
const ASPECT_RATIOS = ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"];
const RESOLUTIONS = ["480P", "720P", "1080P"];
const DURATIONS = ["5", "10", "15"];

type Values = {
  prompt: string;
  aspectRatio: string;
  resolution: string;
  duration: string;
  generateAudio: boolean;
};

export default function GenerateVideo() {
  const { push } = useNavigation();
  const [isLoading, setIsLoading] = useState(false);
  const inFlight = useRef(false);

  async function handleSubmit(values: Values) {
    if (inFlight.current) {
      return;
    }
    const prompt = values.prompt.trim();
    if (!prompt) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Enter a prompt first",
      });
      return;
    }

    inFlight.current = true;
    setIsLoading(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Generating video…",
    });
    try {
      const url = await generate(
        "video",
        "happy-wan",
        {
          prompt,
          aspect_ratio: values.aspectRatio,
          resolution: values.resolution,
          duration: Number(values.duration),
          generate_audio: values.generateAudio,
        },
        (status) => {
          toast.title = status === "pending" ? "Queued…" : "Generating video…";
        },
      );
      toast.style = Toast.Style.Success;
      toast.title = "Video ready";
      push(<Result kind="video" prompt={prompt} url={url} />);
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Generation failed";
      toast.message = error instanceof Error ? error.message : String(error);
    } finally {
      inFlight.current = false;
      setIsLoading(false);
    }
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Generate Video"
            icon={Icon.Video}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="prompt"
        title="Prompt"
        placeholder="Waves rolling onto a beach at sunrise, slow camera push-in"
        autoFocus
      />
      <Form.Dropdown id="aspectRatio" title="Aspect Ratio" defaultValue="16:9">
        {ASPECT_RATIOS.map((ratio) => (
          <Form.Dropdown.Item key={ratio} value={ratio} title={ratio} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown id="resolution" title="Resolution" defaultValue="720P">
        {RESOLUTIONS.map((resolution) => (
          <Form.Dropdown.Item
            key={resolution}
            value={resolution}
            title={resolution}
          />
        ))}
      </Form.Dropdown>
      <Form.Dropdown id="duration" title="Duration" defaultValue="5">
        {DURATIONS.map((duration) => (
          <Form.Dropdown.Item
            key={duration}
            value={duration}
            title={`${duration} seconds`}
          />
        ))}
      </Form.Dropdown>
      <Form.Checkbox
        id="generateAudio"
        title="Audio"
        label="Generate audio"
        defaultValue={false}
      />
      <Form.Description text="Uses the happy-wan model. Video takes longer than images, often a few minutes, and is charged to your ImagineArt balance." />
    </Form>
  );
}
