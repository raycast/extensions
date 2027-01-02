import { CommandBrowser, CommandBrowserCustomViews } from "./components/CommandBrowser";
import { OptionListView } from "./components/OptionListView";
import { PRETTIFY_COMMANDS } from "./lib/registry/prettify";

const COMMAND_SECTIONS = [
  {
    key: "PrettifyMinify",
    title: "Prettify & Minify",
    commands: PRETTIFY_COMMANDS.filter((c) => c.category === "PrettifyMinify"),
  },
];

const CUSTOM_VIEWS: CommandBrowserCustomViews = {
  renderOptionList: (props) => <OptionListView {...props} />,
};

export default function Command() {
  return <CommandBrowser commands={COMMAND_SECTIONS} customViews={CUSTOM_VIEWS} />;
}
