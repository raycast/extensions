import { codeBlock, escapeMarkdown } from "@chrismessina/raycast-markdown-kit";
import { Action, ActionPanel, Detail, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { CopyErrorAction } from "../components/actions";
import { FamilyMetadata } from "../components/FamilyMetadata";
import type { Family } from "../types/catalog";
import { fetchAbout, fetchLicenseText, LICENSE_NAMES } from "../utils/about";
import { specimenUrl } from "../utils/urls";

/** The message is shown as written: it can hold characters Raycast would format. */
const errorMarkdown = (error: Error) => `# Error\n\n${escapeMarkdown(error.message)}`;

/** Google's About text for a family, with its designers' bios. */
export function AboutView({ family }: { family: Family }) {
  const { data, isLoading, error } = useCachedPromise(fetchAbout, [family.family], { onError: () => undefined });
  const markdown =
    error && !data
      ? errorMarkdown(error)
      : data
        ? [
            `# ${escapeMarkdown(family.family)}`,
            data.description,
            ...data.designers.flatMap((d) => (d.bio ? [`## ${escapeMarkdown(d.name)}`, d.bio] : [])),
          ]
            .filter(Boolean)
            .join("\n\n")
        : "";
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={`About ${family.family}`}
      markdown={markdown}
      metadata={
        data ? (
          <Detail.Metadata>
            <FamilyMetadata
              family={family}
              designers={data.designers.map((d) => d.name)}
              license={LICENSE_NAMES[data.license] ?? data.license}
            />
          </Detail.Metadata>
        ) : null
      }
      actions={
        <ActionPanel>
          <OpenAboutPage family={family} />
          {error ? <CopyErrorAction message={error.message} /> : null}
        </ActionPanel>
      }
    />
  );
}

/** The license file shipped with the family, in full. */
export function LicenseView({ family }: { family: Family }) {
  const { data, isLoading, error } = useCachedPromise(fetchLicenseText, [family.family], { onError: () => undefined });
  const markdown =
    error && !data
      ? errorMarkdown(error)
      : data
        ? `# ${escapeMarkdown(data.filename)}\n\n${codeBlock(data.text, "text")}`
        : "";
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={`${family.family} License`}
      markdown={markdown}
      actions={
        <ActionPanel>
          {data ? (
            <Action.CopyToClipboard title="Copy License" content={data.text} shortcut={Keyboard.Shortcut.Common.Copy} />
          ) : null}
          <OpenAboutPage family={family} />
          {error ? <CopyErrorAction message={error.message} /> : null}
        </ActionPanel>
      }
    />
  );
}

function OpenAboutPage({ family }: { family: Family }) {
  return (
    <Action.OpenInBrowser
      title="Open About Page"
      url={specimenUrl(family, "/about")}
      shortcut={Keyboard.Shortcut.Common.Open}
    />
  );
}
