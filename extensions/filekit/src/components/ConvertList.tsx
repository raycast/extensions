import { Action, ActionPanel, Color, Form, Icon, List, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { basename } from "node:path";
import { useMemo, useState } from "react";
import { availableConversions, capabilities, convertSelection } from "../lib/actions/convert-flows";
import { plural } from "../lib/actions/flows";
import { GROUP_ORDER, type Conversion } from "../lib/convert/types";
import { showFailure } from "../lib/feedback";
import { extensionOf } from "../lib/filesystem/names";
import type { Preferences } from "../lib/prefs";

const GROUP_ICON: Record<Conversion["group"], Icon> = {
  Image: Icon.Image,
  "Image Tools": Icon.Wand,
  Document: Icon.Document,
  Data: Icon.CodeBlock,
  Video: Icon.Video,
  Audio: Icon.Music,
};

const MEDIA = new Set(["mkv", "avi", "webm", "wmv", "flv", "mpg", "mpeg", "ts", "ogg", "opus", "wma", "webp"]);

export function ResizeForm({
  paths,
  conversion,
  prefs,
}: {
  paths: string[];
  conversion: Conversion;
  prefs: Preferences;
}) {
  const { pop } = useNavigation();
  const [preset, setPreset] = useState("1600");
  const [error, setError] = useState<string | undefined>();
  return (
    <Form
      navigationTitle={`Resize ${plural(paths.length, "Image")}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Resize"
            icon={Icon.Maximize}
            onSubmit={async (values: { preset: string; custom: string }) => {
              const size = Number.parseInt(values.preset === "custom" ? values.custom : values.preset, 10);
              if (!Number.isFinite(size) || size < 1 || size > 20000) {
                setError("Enter a size from 1 to 20000");
                return;
              }
              pop();
              await convertSelection(paths, conversion, prefs, size).catch(showFailure);
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Images are scaled so the longest side fits. Smaller images are scaled up; the originals stay untouched." />
      <Form.Dropdown id="preset" title="Longest Side" value={preset} onChange={setPreset}>
        {["640", "1024", "1280", "1600", "1920", "2560", "3840"].map((v) => (
          <Form.Dropdown.Item key={v} value={v} title={`${v} px`} />
        ))}
        <Form.Dropdown.Item value="custom" title="Custom…" />
      </Form.Dropdown>
      {preset === "custom" && (
        <Form.TextField id="custom" title="Pixels" error={error} onChange={() => setError(undefined)} />
      )}
    </Form>
  );
}

export function ConvertList({ paths, prefs }: { paths: string[]; prefs: Preferences }) {
  const conversions = usePromise(availableConversions, [paths, prefs]);
  const caps = usePromise(capabilities, [prefs]);
  const list = conversions.data ?? [];
  const exts = useMemo(() => [...new Set(paths.map((p) => extensionOf(basename(p)) || "no extension"))], [paths]);
  const needsFfmpeg = exts.some((e) => MEDIA.has(e)) && !caps.data?.tools.ffmpeg;
  const title = paths.length === 1 ? basename(paths[0]) : plural(paths.length, "file");

  return (
    <List
      isLoading={conversions.isLoading}
      navigationTitle={`Convert ${title}`}
      searchBarPlaceholder="Search formats and tools"
    >
      {!conversions.isLoading && list.length === 0 && (
        <List.EmptyView
          icon={{ source: Icon.Switch, tintColor: Color.SecondaryText }}
          title={exts.length > 1 ? "These files have no conversion in common" : `No conversions for .${exts[0]}`}
          description={
            needsFfmpeg
              ? "Install ffmpeg (brew install ffmpeg) or cwebp for more audio, video and WebP formats."
              : "Supported: images, documents (Markdown, HTML, Word, RTF), data (JSON, YAML, CSV), audio and video."
          }
        />
      )}
      {GROUP_ORDER.map((group) => (
        <List.Section key={group} title={group}>
          {list
            .filter((c) => c.group === group)
            .map((c) => (
              <List.Item
                key={c.id}
                title={c.label}
                subtitle={c.outputExtension === "same" ? undefined : `.${c.outputExtension}`}
                icon={GROUP_ICON[c.group]}
                accessories={[{ text: c.via }]}
                actions={
                  <ActionPanel>
                    {c.needsDimension ? (
                      <Action.Push
                        title={c.label}
                        icon={Icon.Maximize}
                        target={<ResizeForm paths={paths} conversion={c} prefs={prefs} />}
                      />
                    ) : (
                      <Action
                        title={`Convert to ${c.label}`}
                        icon={Icon.Switch}
                        onAction={() => convertSelection(paths, c, prefs).catch(showFailure)}
                      />
                    )}
                  </ActionPanel>
                }
              />
            ))}
        </List.Section>
      ))}
      {needsFfmpeg && list.length > 0 && (
        <List.Section title="More Formats">
          <List.Item
            title="Install ffmpeg for more audio and video formats"
            subtitle="brew install ffmpeg"
            icon={Icon.Download}
          />
        </List.Section>
      )}
    </List>
  );
}
