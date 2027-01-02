import { CommandBrowser, CommandBrowserCustomViews } from "./components/CommandBrowser";
import { OptionListView } from "./components/OptionListView";
import { ConvertCaseView } from "./components/ConvertCaseView";
import { CASE_COMMANDS } from "./lib/registry/case";

const COMMAND_SECTIONS = [
  {
    key: "ChangeCase",
    title: "Change Case & Text",
    commands: CASE_COMMANDS.filter((c) => c.category === "ChangeCase"),
  },
];

const CUSTOM_VIEWS: CommandBrowserCustomViews = {
  renderOptionList: (props) => <OptionListView {...props} />,
  renderConvertCase: (props) => <ConvertCaseView {...props} />,
};

export default function Command() {
  return <CommandBrowser commands={COMMAND_SECTIONS} customViews={CUSTOM_VIEWS} />;
}
