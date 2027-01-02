import { LaunchProps } from "@raycast/api";
import { CommandBrowser, CommandBrowserCustomViews } from "./components/CommandBrowser";
import { OptionListView } from "./components/OptionListView";
import { ConvertCaseView } from "./components/ConvertCaseView";
import { RegexTesterView } from "./components/RegexTesterView";
import { TextSlotsView } from "./components/TextSlotsView";
import { COMMAND_SECTIONS } from "./lib/commands";
import { PipelineStep } from "./lib/pipelines";

interface IndexLaunchContext {
  initialInput?: string;
  chainSteps?: PipelineStep[];
  initialChainInput?: string;
}

const CUSTOM_VIEWS: CommandBrowserCustomViews = {
  renderOptionList: (props) => <OptionListView {...props} />,
  renderConvertCase: (props) => <ConvertCaseView {...props} />,
  renderRegexTester: (props) => <RegexTesterView {...props} />,
  renderTextSlots: (props) => <TextSlotsView {...props} />,
};

export default function Command(props: LaunchProps<{ launchContext?: IndexLaunchContext }>) {
  return (
    <CommandBrowser
      commands={COMMAND_SECTIONS}
      isAllCommandsView
      initialInput={props.launchContext?.initialInput}
      initialChainSteps={props.launchContext?.chainSteps}
      initialChainInput={props.launchContext?.initialChainInput}
      customViews={CUSTOM_VIEWS}
    />
  );
}
