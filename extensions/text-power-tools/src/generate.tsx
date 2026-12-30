import { CommandBrowser, CommandBrowserCustomViews } from "./components/CommandBrowser";
import { OptionListView } from "./components/OptionListView";
import { GENERATE_COMMANDS } from "./lib/registry/generate";
import { GENERATE_FAKE_COMMANDS } from "./lib/registry/generateFake";

const COMMANDS = [...GENERATE_COMMANDS, ...GENERATE_FAKE_COMMANDS];

const COMMAND_SECTIONS = [
  {
    key: "Generate",
    title: "Generate & Insert",
    commands: COMMANDS.filter((c) => c.category === "Generate"),
  },
];

const CUSTOM_VIEWS: CommandBrowserCustomViews = {
  renderOptionList: (props) => <OptionListView {...props} />,
};

export default function Command() {
  return <CommandBrowser commands={COMMAND_SECTIONS} customViews={CUSTOM_VIEWS} />;
}
