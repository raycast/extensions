import { CommandBrowser, CommandBrowserCustomViews } from "./components/CommandBrowser";
import { OptionListView } from "./components/OptionListView";
import { ENCODE_COMMANDS } from "./lib/registry/encode";
import { JSON_YAML_COMMANDS } from "./lib/registry/jsonYaml";

const COMMANDS = [...ENCODE_COMMANDS, ...JSON_YAML_COMMANDS];

const COMMAND_SECTIONS = [
  {
    key: "EncodeDecode",
    title: "Encode, Decode & Hash",
    commands: COMMANDS.filter((c) => c.category === "EncodeDecode"),
  },
];

const CUSTOM_VIEWS: CommandBrowserCustomViews = {
  renderOptionList: (props) => <OptionListView {...props} />,
};

export default function Command() {
  return <CommandBrowser commands={COMMAND_SECTIONS} customViews={CUSTOM_VIEWS} />;
}
