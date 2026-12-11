import { Color, Icon, List, type Image } from "@raycast/api";
import { strengthMeterBlocks } from "./lib/strength";
import { PIN_GUIDANCE } from "./lib/pin";
import { renderPasswordMarkdown } from "./lib/preview";
import { type PasswordResult, type StrengthLabel } from "./lib/types";

const STRENGTH_COLORS: Record<StrengthLabel, Color> = {
  Weak: Color.Red,
  Fair: Color.Orange,
  Strong: Color.Yellow,
  Excellent: Color.Green,
};

export function PasswordDetail(props: {
  password: string | null;
  visible: boolean;
  result: PasswordResult | null;
  separator?: { icon: Image.ImageLike; text: string } | null;
  note?: string | null;
}) {
  const shown = props.password === null ? null : props.visible ? props.password : "•".repeat(props.password.length);
  const markdown = shown === null ? "Set a valid configuration to generate a password." : renderPasswordMarkdown(shown);
  const blocks = props.result === null ? 0 : strengthMeterBlocks(props.result.entropyBits);
  const tint = props.result === null ? Color.SecondaryText : STRENGTH_COLORS[props.result.strength];
  const lengthLabel = props.result?.type === "memorable" ? "Characters" : "Length";

  return (
    <List.Item.Detail
      markdown={markdown}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label
            title={props.result === null ? "Strength" : `Strength: ${props.result.strength}`}
            icon={{ source: Icon.Circle, tintColor: tint }}
          />
          <List.Item.Detail.Metadata.TagList title="Meter">
            {Array.from({ length: 10 }, (_, index) => (
              <List.Item.Detail.Metadata.TagList.Item
                key={index}
                icon={{ source: Icon.Circle, tintColor: index < blocks ? tint : Color.SecondaryText }}
              />
            ))}
          </List.Item.Detail.Metadata.TagList>
          <List.Item.Detail.Metadata.Label
            title={props.result === null ? "Entropy" : `Entropy: ${props.result.entropyBits.toFixed(1)} bits`}
          />
          <List.Item.Detail.Metadata.Label
            title={props.result === null ? lengthLabel : `${lengthLabel}: ${props.result.length}`}
          />
          {props.result?.type === "memorable" && props.separator ? (
            <List.Item.Detail.Metadata.Label
              title="Separator"
              text={props.separator.text}
              icon={props.separator.icon}
            />
          ) : null}
          <List.Item.Detail.Metadata.Separator />
          <List.Item.Detail.Metadata.Label title="Generation" text="On this Mac" icon={Icon.Lock} />
          {props.note ? <List.Item.Detail.Metadata.Label title="Note" text={props.note} /> : null}
          {props.result?.type === "pin" ? <List.Item.Detail.Metadata.Label title="Note" text={PIN_GUIDANCE} /> : null}
        </List.Item.Detail.Metadata>
      }
    />
  );
}
