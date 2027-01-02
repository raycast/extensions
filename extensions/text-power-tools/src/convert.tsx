import { CommandBrowser, CommandBrowserCustomViews } from "./components/CommandBrowser";
import { OptionListView } from "./components/OptionListView";
import { CONVERT_COMMANDS } from "./lib/registry/convert";

const COMMAND_SECTIONS = [
  {
    key: "Convert",
    title: "Convert",
    commands: CONVERT_COMMANDS.filter((c) => c.category === "Convert"),
  },
];

const CUSTOM_VIEWS: CommandBrowserCustomViews = {
  renderOptionList: (props) => <OptionListView {...props} />,
};

export default function Command() {
  return <CommandBrowser commands={COMMAND_SECTIONS} customViews={CUSTOM_VIEWS} />;
}
