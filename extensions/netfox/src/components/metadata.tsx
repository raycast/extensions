import { Color, List } from "@raycast/api";

const { Metadata } = List.Item.Detail;

/**
 * A value in the side pane, drawn as a tag. Raycast cuts a label's text that opens with a digit
 * ("192.168.1.9" becomes "1…9"), and a date with its time; a tag is drawn whole. No row without a
 * value.
 */
export function ValueRow(props: { title: string; value: string | number | null | undefined; color?: Color }) {
  if (props.value === null || props.value === undefined || props.value === "") return null;
  return (
    <Metadata.TagList title={props.title}>
      <Metadata.TagList.Item text={String(props.value)} color={props.color} />
    </Metadata.TagList>
  );
}

/** Several short values side by side, or nothing. */
export function ValuesRow(props: { title: string; values: (string | number)[]; color?: Color }) {
  if (props.values.length === 0) return null;
  return (
    <Metadata.TagList title={props.title}>
      {props.values.map((value, index) => (
        <Metadata.TagList.Item key={`${value}-${index}`} text={String(value)} color={props.color} />
      ))}
    </Metadata.TagList>
  );
}
