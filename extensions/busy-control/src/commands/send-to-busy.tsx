import { Action, ActionPanel, Color, Form, Icon, Keyboard } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { toBusyError } from "../api/errors";
import { PreferencesAction, runAction } from "../components/actions";
import { getApi } from "../preferences";
import {
  clearDisplay,
  parseSeconds,
  parseText,
  playSound,
  sendAnimation,
  sendImage,
  sendText,
  stopSound,
  type MediaSource,
} from "../services/media";
import { STOCK_ANIMATIONS, STOCK_IMAGES, STOCK_SOUNDS, type StockItem } from "../services/stock";
import { FONTS, type Font } from "../types/display";
import { ANIMATION_EXTENSIONS, IMAGE_EXTENSIONS, SOUND_EXTENSIONS } from "../utils/convert";

const FILE = "file";

const COLORS = [
  { title: "White", value: "#FFFFFF", tint: Color.PrimaryText },
  { title: "Red", value: "#FF2020", tint: Color.Red },
  { title: "Orange", value: "#FF8000", tint: Color.Orange },
  { title: "Yellow", value: "#FFD000", tint: Color.Yellow },
  { title: "Green", value: "#00FF60", tint: Color.Green },
  { title: "Blue", value: "#3090FF", tint: Color.Blue },
  { title: "Purple", value: "#A050FF", tint: Color.Purple },
];

type Kind = "text" | "image" | "animation" | "sound";

interface Values {
  kind: string;
  text: string;
  font: string;
  color: string;
  image: string;
  animation: string;
  sound: string;
  file: string[];
  duration: string;
}

const FILE_HINTS: Record<Exclude<Kind, "text">, { extensions: string[]; info: string }> = {
  image: { extensions: IMAGE_EXTENSIONS, info: "The image is resized to fit the 72 by 16 pixel display." },
  animation: { extensions: ANIMATION_EXTENSIONS, info: "Use a BUSY Bar .anim file, for example from the Draw tool." },
  sound: { extensions: SOUND_EXTENSIONS, info: "Use a sound of 15 seconds or less." },
};

export default function SendToBusy() {
  const form: ReturnType<typeof useForm<Values>> = useForm<Values>({
    initialValues: {
      kind: "text",
      font: "normal",
      color: COLORS[0].value,
      image: STOCK_IMAGES[0].path,
      animation: STOCK_ANIMATIONS[0].path,
      sound: STOCK_SOUNDS[0].path,
      duration: "0",
    },
    async onSubmit(submitted) {
      await runAction({
        ...describe(submitted),
        work: async (toast) => {
          const result = await send(submitted);
          if (result) toast.message = result.warning;
        },
      });
    },
    validation: {
      text: (text) => (form.values.kind === "text" ? messageFrom(() => parseText(text ?? "")) : undefined),
      duration: (text) => (form.values.kind === "sound" ? undefined : messageFrom(() => parseSeconds(text ?? ""))),
      file: (files) => (usesFile(form.values) && !files?.length ? "Select a file" : undefined),
    },
  });

  const { handleSubmit, itemProps, values } = form;
  const kind = values.kind as Kind;

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={kind === "sound" ? "Play Sound" : "Send to BUSY"}
            icon={Icon.Upload}
            onSubmit={handleSubmit}
          />
          <Action
            title="Clear Display"
            icon={Icon.Eraser}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={() =>
              runAction({
                progress: "Clearing display",
                success: "Display cleared",
                nothingToDo: "Nothing to clear",
                work: () => clearDisplay(getApi()),
              })
            }
          />
          <Action
            title="Stop Sound"
            icon={Icon.SpeakerOff}
            shortcut={{ modifiers: ["cmd", "shift"], key: "x" }}
            onAction={() =>
              runAction({
                progress: "Stopping sound",
                success: "Sound stopped",
                nothingToDo: "No sound is playing",
                work: () => stopSound(getApi()),
              })
            }
          />
          <PreferencesAction />
        </ActionPanel>
      }
    >
      <Form.Dropdown title="Type" {...itemProps.kind}>
        <Form.Dropdown.Item value="text" title="Text" icon={Icon.Text} />
        <Form.Dropdown.Item value="image" title="Image" icon={Icon.Image} />
        <Form.Dropdown.Item value="animation" title="Animation" icon={Icon.Video} />
        <Form.Dropdown.Item value="sound" title="Sound" icon={Icon.Music} />
      </Form.Dropdown>
      {kind === "text" && (
        <>
          <Form.TextField title="Text" placeholder="Back in 5 minutes" info="Long text scrolls." {...itemProps.text} />
          <Form.Dropdown title="Font" {...itemProps.font}>
            {FONTS.map((font) => (
              <Form.Dropdown.Item key={font} value={font} title={toTitle(font)} />
            ))}
          </Form.Dropdown>
          <Form.Dropdown title="Color" {...itemProps.color}>
            {COLORS.map(({ title, value, tint }) => (
              <Form.Dropdown.Item
                key={value}
                value={value}
                title={title}
                icon={{ source: Icon.CircleFilled, tintColor: tint }}
              />
            ))}
          </Form.Dropdown>
        </>
      )}
      {kind === "image" && <StockDropdown title="Image" items={STOCK_IMAGES} {...itemProps.image} />}
      {kind === "animation" && <StockDropdown title="Animation" items={STOCK_ANIMATIONS} {...itemProps.animation} />}
      {kind === "sound" && <StockDropdown title="Sound" items={STOCK_SOUNDS} {...itemProps.sound} />}
      {kind !== "text" && usesFile(values) && (
        <Form.FilePicker
          title="File"
          allowMultipleSelection={false}
          info={`${FILE_HINTS[kind].info} File types: ${FILE_HINTS[kind].extensions.join(", ")}.`}
          {...itemProps.file}
        />
      )}
      {kind !== "sound" && (
        <Form.TextField
          title="Seconds"
          placeholder="10"
          info="Time on the display. 0 keeps it until you clear it."
          {...itemProps.duration}
        />
      )}
    </Form>
  );
}

function StockDropdown({ items, ...props }: { items: StockItem[] } & Form.Dropdown.Props) {
  return (
    <Form.Dropdown {...props}>
      <Form.Dropdown.Item value={FILE} title="Choose File…" icon={Icon.Finder} />
      <Form.Dropdown.Section title="On the BUSY Bar">
        {items.map((item) => (
          <Form.Dropdown.Item key={item.path} value={item.path} title={item.title} />
        ))}
      </Form.Dropdown.Section>
    </Form.Dropdown>
  );
}

function usesFile(values: Values): boolean {
  return values.kind !== "text" && values[values.kind as Exclude<Kind, "text">] === FILE;
}

function toSource(choice: string, files: string[]): MediaSource {
  return choice === FILE ? { file: files[0] } : { stock: choice };
}

async function send(values: Values) {
  const api = getApi();
  switch (values.kind as Kind) {
    case "text":
      return sendText(api, {
        text: values.text,
        font: values.font as Font,
        color: values.color,
        duration: parseSeconds(values.duration),
      });
    case "image":
      return sendImage(api, toSource(values.image, values.file), parseSeconds(values.duration));
    case "animation":
      return sendAnimation(api, toSource(values.animation, values.file), parseSeconds(values.duration));
    case "sound":
      return playSound(api, toSource(values.sound, values.file));
  }
}

function describe(values: Values): { progress: string; success: string } {
  if (values.kind === "sound") return { progress: "Sending sound", success: "Sound is playing" };
  return { progress: `Sending ${values.kind}`, success: `${toTitle(values.kind)} is on the BUSY Bar` };
}

function toTitle(value: string): string {
  return value
    .split("_")
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(" ");
}

function messageFrom(parse: () => unknown): string | undefined {
  try {
    parse();
  } catch (error) {
    return toBusyError(error).message;
  }
}
