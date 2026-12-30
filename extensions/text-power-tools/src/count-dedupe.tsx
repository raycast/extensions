import { CommandBrowser, CommandBrowserCustomViews } from "./components/CommandBrowser";
import { OptionListView } from "./components/OptionListView";
import { COUNT_COMMANDS } from "./lib/registry/count";

const COMMAND_SECTIONS = [
  {
    key: "Count",
    title: "Count & Deduplicate",
    commands: COUNT_COMMANDS.filter((c) => c.category === "Count"),
  },
];

const CUSTOM_VIEWS: CommandBrowserCustomViews = {
  renderOptionList: (props) => <OptionListView {...props} />,
};

export default function Command() {
  return <CommandBrowser commands={COMMAND_SECTIONS} customViews={CUSTOM_VIEWS} />;
}
