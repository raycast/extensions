import { Detail } from "@raycast/api";
import type { Family } from "../types/catalog";
import { plural } from "../utils/format";
import { slopes } from "../utils/styles";
import { specimenUrl } from "../utils/urls";

/**
 * What a family is, for the sidebar of both Manage Font and Show About, so the two always share the
 * same rows, names, and order. Each view adds its own rows before or after.
 */
export function FamilyMetadata({
  family,
  designers,
  license,
}: {
  family: Family;
  designers?: string[];
  license?: string;
}) {
  const names = designers?.length ? designers : family.designers;
  return (
    <>
      <Detail.Metadata.Label
        title="Styles"
        text={family.axes.length > 0 ? `Variable, ${slopes(family)}` : plural(family.styles.length, "style", "styles")}
      />
      {family.axes.length > 0 ? (
        <Detail.Metadata.TagList title="Axes">
          {family.axes.map((a) => (
            <Detail.Metadata.TagList.Item key={a.tag} text={`${a.tag} ${a.min}–${a.max}`} />
          ))}
        </Detail.Metadata.TagList>
      ) : null}
      {names.length > 0 ? <Detail.Metadata.Label title="Designers" text={names.join(", ")} /> : null}
      <Detail.Metadata.Label title="Category" text={family.category} />
      {family.dateAdded ? <Detail.Metadata.Label title="Added" text={family.dateAdded} /> : null}
      {license ? <Detail.Metadata.Label title="License" text={license} /> : null}
      <Detail.Metadata.Link title="Google Fonts" text="About page" target={specimenUrl(family, "/about")} />
    </>
  );
}
