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

// Aspect ratios the imagineart-2.0 model accepts (see GET /v1/models).
const ASPECT_RATIOS = [
  "1:1",
  "16:9",
  "9:16",
  "4:3",
  "3:4",
  "3:2",
  "2:3",
  "21:9",
  "4:5",
  "5:4",
];

type Values = {
  prompt: string;
  aspectRatio: string;
};

export default function GenerateImage() {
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
      title: "Generating image…",
    });
    try {
      const url = await generate(
        "image",
        "imagineart-2.0",
        { prompt, aspect_ratio: values.aspectRatio },
        (status) => {
          toast.title = status === "pending" ? "Queued…" : "Generating image…";
        },
      );
      toast.style = Toast.Style.Success;
      toast.title = "Image ready";
      push(<Result kind="image" prompt={prompt} url={url} />);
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
            title="Generate Image"
            icon={Icon.Image}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="prompt"
        title="Prompt"
        placeholder="A lighthouse above a stormy sea at dusk, photorealistic"
        autoFocus
      />
      <Form.Dropdown id="aspectRatio" title="Aspect Ratio" defaultValue="1:1">
        {ASPECT_RATIOS.map((ratio) => (
          <Form.Dropdown.Item key={ratio} value={ratio} title={ratio} />
        ))}
      </Form.Dropdown>
      <Form.Description text="Uses the imagineart-2.0 model. Generation usually takes under a minute and is charged to your ImagineArt balance." />
    </Form>
  );
}
