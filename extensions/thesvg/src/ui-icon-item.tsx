import {
  Action,
  ActionPanel,
  environment,
  Grid,
  Icon,
  Keyboard,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import {
  fetchUiIconImages,
  findSimilarUiIcons,
  getUiCdnUrl,
  getUiIconPageUrl,
  getUiIconUrl,
  type UiIconEntry,
} from "./api";
import { IconCopyActions } from "./copy-actions";
import { IconDetailScreen, IconGallery } from "./icon-detail";
import { getPrimaryAction } from "./primary-action";

const INK_LIGHT = "#1a1a1a";
const INK_DARK = "#f2f2f2";

export const inkForTheme = (): string =>
  environment.appearance === "dark" ? INK_DARK : INK_LIGHT;

type ItemProps = {
  icon: UiIconEntry;
  look: string;
  looks: string[];
  image?: string;
  showCategory: boolean;
};

/** Details screen: large preview, description and links, with compare and similar one key away. */
function UiIconDetail({
  icon,
  look,
  looks,
}: Omit<ItemProps, "image" | "showCategory">) {
  const files = looks.map((l) => ({
    name: l,
    url: getUiIconUrl(icon.slug, l),
  }));
  const pageUrl = getUiIconPageUrl(icon.slug);
  return (
    <IconDetailScreen
      title={icon.title}
      slug={icon.slug}
      description={`${icon.title} is a ${icon.category.toLowerCase()} UI icon, drawn in ${looks.length} looks.`}
      pageUrl={pageUrl}
      variants={files}
      initial={look}
      facts={[
        { label: "Category", value: icon.category },
        { label: "Slug", value: icon.slug },
      ]}
      tags={icon.tags}
      links={[
        { title: "Page", text: "Open on thesvg.org", url: pageUrl },
        {
          title: "SVG file",
          text: `${icon.slug}/${look}.svg`,
          url: getUiIconUrl(icon.slug, look),
        },
        {
          title: "npm",
          text: "@thesvg/ui-react",
          url: "https://www.npmjs.com/package/@thesvg/ui-react",
        },
      ]}
      extraActions={
        <ActionPanel.Section title="Explore">
          <Action.Push
            title="Compare All Looks"
            icon={Icon.AppWindowGrid3x3}
            shortcut={{
              macOS: { modifiers: ["cmd", "opt"], key: "l" },
              Windows: { modifiers: ["ctrl", "alt"], key: "l" },
            }}
            target={
              <IconGallery
                title={icon.title}
                slug={icon.slug}
                pageUrl={pageUrl}
                variants={files}
                columns={looks.length}
                subtitle="Press Enter on a look to copy it"
              />
            }
          />
          <Action.Push
            title="Browse Similar Icons"
            icon={Icon.MagnifyingGlass}
            shortcut={Keyboard.Shortcut.Common.Duplicate}
            target={<SimilarUiIcons icon={icon} look={look} looks={looks} />}
          />
        </ActionPanel.Section>
      }
    />
  );
}

export function UiIconItem({
  icon,
  look,
  looks,
  image,
  showCategory,
}: ItemProps) {
  const svgUrl = getUiIconUrl(icon.slug, look);
  const primary = getPrimaryAction();
  const details = (
    <ActionPanel.Section>
      <Action.Push
        title="Show Details"
        icon={Icon.Sidebar}
        shortcut={Keyboard.Shortcut.Common.ToggleQuickLook}
        target={<UiIconDetail icon={icon} look={look} looks={looks} />}
      />
    </ActionPanel.Section>
  );
  const copy = (
    <IconCopyActions
      svgUrl={svgUrl}
      slug={icon.slug}
      title={icon.title}
      fileName={`${icon.slug}-${look}`}
      cdnUrl={getUiCdnUrl(icon.slug, look)}
    />
  );
  return (
    <Grid.Item
      id={icon.slug}
      title={icon.title}
      subtitle={showCategory ? icon.category : undefined}
      content={{ source: image ?? svgUrl, fallback: Icon.Image }}
      keywords={[icon.slug, icon.category, ...icon.tags]}
      actions={
        <ActionPanel>
          {primary === "showDetails" ? (
            <>
              {details}
              {copy}
            </>
          ) : (
            <>
              {copy}
              {details}
            </>
          )}
          <ActionPanel.Section>
            <Action.OpenInBrowser
              title="Open on TheSVG"
              url={getUiIconPageUrl(icon.slug)}
              shortcut={Keyboard.Shortcut.Common.Open}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

/** The icons most like the given one, with the same actions as the main grid. */
export function SimilarUiIcons({
  icon,
  look,
  looks,
}: Omit<ItemProps, "image" | "showCategory">) {
  const ink = inkForTheme();
  const { data, isLoading, error, revalidate } = useCachedPromise(
    findSimilarUiIcons,
    [icon.slug, 40],
  );
  const similar = data ?? [];
  const slugKey = similar.map((i) => i.slug).join(",");
  const { data: imageSet } = useCachedPromise(
    async (key: string, l: string, color: string) => ({
      look: l,
      map: await fetchUiIconImages(key ? key.split(",") : [], l, color),
    }),
    [slugKey, look, ink],
  );
  // Images from another look are never shown next to this look's copy actions.
  const images = imageSet?.look === look ? imageSet.map : undefined;
  return (
    <Grid
      navigationTitle={`Similar to ${icon.title}`}
      columns={8}
      inset={Grid.Inset.Large}
      aspectRatio="1"
      fit={Grid.Fit.Contain}
      isLoading={isLoading}
    >
      {similar.map((i) => (
        <UiIconItem
          key={i.slug}
          icon={i}
          look={look}
          looks={looks}
          image={images?.[i.slug]}
          showCategory
        />
      ))}
      {similar.length === 0 && !isLoading && (
        <Grid.EmptyView
          title={
            error ? "Could not load similar icons" : "No similar icons found"
          }
          description={error instanceof Error ? error.message : undefined}
          icon={Icon.MagnifyingGlass}
          actions={
            error ? (
              <ActionPanel>
                <Action
                  title="Retry"
                  icon={Icon.ArrowClockwise}
                  onAction={revalidate}
                />
              </ActionPanel>
            ) : undefined
          }
        />
      )}
    </Grid>
  );
}
