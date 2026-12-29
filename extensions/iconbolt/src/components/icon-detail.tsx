import { Color, Detail } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getIconDetails } from "../lib/api";
import { type IconRef, type IconSet, iconTitle, isSingleColor, setPageURL, styles, svgURL } from "../lib/icons";
import { IconActionPanel } from "./icon-action-panel";

interface IconDetailProps {
  icon: IconRef;
  set: IconSet | undefined;
  insideSet?: boolean;
}

/** An icon up close, with who made it and under which license. */
export function IconDetail({ icon, set, insideSet }: IconDetailProps) {
  const { data, isLoading } = useCachedPromise(getIconDetails, [icon], {
    failureToastOptions: { title: "Could not load the license" },
  });
  const title = iconTitle(icon);
  const tint = isSingleColor(icon.set, set?.style) ? `&raycast-tint-color=${Color.PrimaryText}` : "";
  // The set is mostly known already, so only the author and license have to load.
  const setName = set?.name ?? data?.iconset.name;
  const styleName = styles.find(({ slug }) => slug === set?.style)?.name ?? data?.iconset.style.name;
  const pending = isLoading ? "Loading…" : "Not available";
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={title}
      markdown={`![${title.replace(/[[\]\\]/g, "")}](${svgURL(icon)}?raycast-width=256&raycast-height=256${tint})`}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Name" text={title} />
          <MetadataLink
            title="Icon Set"
            link={setName ? { name: setName, url: setPageURL(icon.set) } : undefined}
            pending={pending}
          />
          <Detail.Metadata.Label title="Style" text={styleName ?? pending} />
          <Detail.Metadata.Separator />
          <MetadataLink title="Author" link={data?.iconset.author} pending={pending} />
          <MetadataLink title="License" link={data?.iconset.license} pending={pending} />
        </Detail.Metadata>
      }
      actions={<IconActionPanel icon={icon} set={set} insideSet={insideSet} insideDetail />}
    />
  );
}

interface MetadataLinkProps {
  title: string;
  link: { name: string; url: string } | undefined;
  /** What to show as long as there is no link. */
  pending: string;
}

const MetadataLink = ({ title, link, pending }: MetadataLinkProps) =>
  link ? (
    <Detail.Metadata.Link title={title} text={link.name} target={link.url} />
  ) : (
    <Detail.Metadata.Label title={title} text={{ value: pending, color: Color.SecondaryText }} />
  );
