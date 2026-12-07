import { useState, type ReactNode } from "react";
import {
  Action,
  ActionPanel,
  Color,
  Detail,
  environment,
  Grid,
  Icon,
  Keyboard,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { fetchCrispDataUri } from "./api";
import { IconCopyActions } from "./copy-actions";

type VariantFile = { name: string; url: string };

type Props = {
  title: string;
  slug: string;
  pageUrl: string;
  variants: VariantFile[];
  /** Tiles per row; use the number of variants so they sit in one row. */
  columns: number;
  /** Short line under the title, for example the category and tags. */
  subtitle?: string;
  /** More grid sections shown under the variants, for example similar icons. */
  children?: ReactNode;
};

// Rendered at 4x the tile size so previews stay sharp when enlarged.
const RENDER_PX = 512;
const INK_LIGHT = "#1a1a1a";
const INK_DARK = "#f2f2f2";

/** Every variant of one icon in a single row, each with its own copy and save actions. */
export function IconGallery({
  title,
  slug,
  pageUrl,
  variants,
  columns,
  subtitle,
  children,
}: Props) {
  const ink = environment.appearance === "dark" ? INK_DARK : INK_LIGHT;
  const { data, isLoading } = useCachedPromise(
    async (files: VariantFile[], color: string) =>
      Object.fromEntries(
        await Promise.all(
          files.map(
            async (f) =>
              [
                f.name,
                await fetchCrispDataUri(f.url, color, RENDER_PX),
              ] as const,
          ),
        ),
      ),
    [variants, ink],
  );

  return (
    <Grid
      navigationTitle={title}
      isLoading={isLoading}
      columns={columns}
      inset={Grid.Inset.Small}
      aspectRatio="1"
      fit={Grid.Fit.Contain}
    >
      <Grid.Section title={title} subtitle={subtitle}>
        {variants.map((v) => (
          <Grid.Item
            key={v.name}
            id={v.name}
            title={v.name}
            content={{ source: data?.[v.name] ?? v.url, fallback: Icon.Image }}
            actions={
              <ActionPanel>
                <IconCopyActions
                  svgUrl={v.url}
                  slug={slug}
                  title={`${title} (${v.name})`}
                  fileName={`${slug}-${v.name}`}
                />
                <ActionPanel.Section>
                  <Action.OpenInBrowser
                    title="Open on TheSVG"
                    url={pageUrl}
                    shortcut={Keyboard.Shortcut.Common.Open}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        ))}
      </Grid.Section>
      {children}
    </Grid>
  );
}

type Fact = { label: string; value: string };
type LinkRow = { title: string; text: string; url: string };

type DetailProps = {
  title: string;
  slug: string;
  description: string;
  pageUrl: string;
  /** Looks or shapes; the first matching `initial` is shown large. */
  variants: VariantFile[];
  initial: string;
  facts: Fact[];
  tags?: string[];
  links: LinkRow[];
  /** Extra action sections, for example comparing looks or browsing similar icons. */
  extraActions?: ReactNode;
};

const PREVIEW_PX = 280;

/**
 * One icon at full size with its description, tags and links in a side panel.
 * Cmd+Shift+Right and Left step through the looks so the big preview can be compared.
 */
export function IconDetailScreen({
  title,
  slug,
  description,
  pageUrl,
  variants,
  initial,
  facts,
  tags,
  links,
  extraActions,
}: DetailProps) {
  const ink = environment.appearance === "dark" ? INK_DARK : INK_LIGHT;
  const start = Math.max(
    0,
    variants.findIndex((v) => v.name === initial),
  );
  const [index, setIndex] = useState(start);
  const current = variants[index] ?? variants[0];

  const { data, isLoading } = useCachedPromise(
    async (url: string, color: string) => ({
      url,
      uri: await fetchCrispDataUri(url, color, RENDER_PX),
    }),
    [current.url, ink],
    { keepPreviousData: true },
  );
  // Only a preview of the file the actions use may be shown.
  const preview = data?.url === current.url ? data.uri : null;

  const step = (delta: number) =>
    setIndex((i) => (i + delta + variants.length) % variants.length);

  return (
    <Detail
      navigationTitle={`${title} (${current.name})`}
      isLoading={isLoading}
      markdown={
        preview
          ? `![${title}](${preview}?raycast-width=${PREVIEW_PX}&raycast-height=${PREVIEW_PX})`
          : `# ${title}`
      }
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="About" text={description} />
          {facts.map((f) => (
            <Detail.Metadata.Label
              key={f.label}
              title={f.label}
              text={f.value}
            />
          ))}
          <Detail.Metadata.TagList title="Shown now">
            {variants.map((v) => (
              <Detail.Metadata.TagList.Item
                key={v.name}
                text={v.name}
                color={v.name === current.name ? Color.Orange : undefined}
              />
            ))}
          </Detail.Metadata.TagList>
          {tags && tags.length > 0 && (
            <Detail.Metadata.TagList title="Tags">
              {tags.map((t) => (
                <Detail.Metadata.TagList.Item key={t} text={t} />
              ))}
            </Detail.Metadata.TagList>
          )}
          <Detail.Metadata.Separator />
          {links.map((l) => (
            <Detail.Metadata.Link
              key={l.title}
              title={l.title}
              text={l.text}
              target={l.url}
            />
          ))}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <IconCopyActions
            svgUrl={current.url}
            slug={slug}
            title={`${title} (${current.name})`}
            fileName={`${slug}-${current.name}`}
          />
          <ActionPanel.Section title="Looks">
            <Action
              title="Next Look"
              icon={Icon.ArrowRight}
              shortcut={{
                macOS: { modifiers: ["cmd", "shift"], key: "arrowRight" },
                Windows: { modifiers: ["ctrl", "shift"], key: "arrowRight" },
              }}
              onAction={() => step(1)}
            />
            <Action
              title="Previous Look"
              icon={Icon.ArrowLeft}
              shortcut={{
                macOS: { modifiers: ["cmd", "shift"], key: "arrowLeft" },
                Windows: { modifiers: ["ctrl", "shift"], key: "arrowLeft" },
              }}
              onAction={() => step(-1)}
            />
          </ActionPanel.Section>
          {extraActions}
          <ActionPanel.Section>
            <Action.OpenInBrowser
              title="Open on TheSVG"
              url={pageUrl}
              shortcut={Keyboard.Shortcut.Common.Open}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
