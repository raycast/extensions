import { CommandBrowser, CommandBrowserCustomViews } from "./components/CommandBrowser";
import { OptionListView } from "./components/OptionListView";
import { RegexTesterView } from "./components/RegexTesterView";
import { EXTRACT_COMMANDS } from "./lib/registry/extract";

const COMMAND_SECTIONS = [
  {
    key: "Extract",
    title: "Extract",
    commands: EXTRACT_COMMANDS.filter((c) => c.category === "Extract"),
  },
];

const CUSTOM_VIEWS: CommandBrowserCustomViews = {
  renderOptionList: (props) => <OptionListView {...props} />,
  renderRegexTester: (props) => <RegexTesterView {...props} />,
};

export default function Command() {
  return <CommandBrowser commands={COMMAND_SECTIONS} customViews={CUSTOM_VIEWS} />;
}
