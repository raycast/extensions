import { CommandBrowser, CommandBrowserCustomViews } from "./components/CommandBrowser";
import { OptionListView } from "./components/OptionListView";
import { SANITIZE_COMMANDS } from "./lib/registry/sanitize";
import { ADVANCED_COMMANDS } from "./lib/registry/advanced";

const COMMANDS = [...SANITIZE_COMMANDS, ...ADVANCED_COMMANDS.filter((c) => c.category === "Sanitize")];

const COMMAND_SECTIONS = [
  {
    key: "Sanitize",
    title: "Trim, Tidy & Sanitize",
    commands: COMMANDS.filter((c) => c.category === "Sanitize"),
  },
];

const CUSTOM_VIEWS: CommandBrowserCustomViews = {
  renderOptionList: (props) => <OptionListView {...props} />,
};

export default function Command() {
  return <CommandBrowser commands={COMMAND_SECTIONS} customViews={CUSTOM_VIEWS} />;
}
