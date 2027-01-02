import { DirectCommand, DirectCommandProps } from "./DirectCommand";
import { OptionListView } from "./OptionListView";

export function DirectOptionListCommand(props: Omit<DirectCommandProps, "renderOptionList">) {
  return <DirectCommand {...props} renderOptionList={(optionProps) => <OptionListView {...optionProps} />} />;
}
