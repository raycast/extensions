import { CommandBrowser, CommandBrowserCustomViews } from "./components/CommandBrowser";
import { OptionListView } from "./components/OptionListView";
import { FORMAT_COMMANDS } from "./lib/registry/format";
import { ADVANCED_COMMANDS } from "./lib/registry/advanced";

const COMMANDS = [...FORMAT_COMMANDS, ...ADVANCED_COMMANDS.filter((c) => c.category === "Format")];

const COMMAND_SECTIONS = [
  {
    key: "Format",
    title: "Format",
    commands: COMMANDS.filter((c) => c.category === "Format"),
  },
];

const CUSTOM_VIEWS: CommandBrowserCustomViews = {
  renderOptionList: (props) => <OptionListView {...props} />,
};

export default function Command() {
  return <CommandBrowser commands={COMMAND_SECTIONS} customViews={CUSTOM_VIEWS} />;
}
