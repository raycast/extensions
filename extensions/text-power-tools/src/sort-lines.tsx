import { CommandBrowser, CommandBrowserCustomViews } from "./components/CommandBrowser";
import { OptionListView } from "./components/OptionListView";
import { SORT_COMMANDS } from "./lib/registry/sort";

const COMMAND_SECTIONS = [
  {
    key: "Sort",
    title: "Sort",
    commands: SORT_COMMANDS.filter((c) => c.category === "Sort"),
  },
];

const CUSTOM_VIEWS: CommandBrowserCustomViews = {
  renderOptionList: (props) => <OptionListView {...props} />,
};

export default function Command() {
  return <CommandBrowser commands={COMMAND_SECTIONS} customViews={CUSTOM_VIEWS} />;
}
