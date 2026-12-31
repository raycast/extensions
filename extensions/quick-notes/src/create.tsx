import { LaunchProps } from "@raycast/api";
import CreateEditNoteForm from "./components/createEditNoteForm";
import StoreGate from "./components/storeGate";

const CreateCmd = (props: LaunchProps<{ arguments: Arguments.Create }>) => {
  const { title, note } = props.arguments;
  return (
    <StoreGate keepOpen>
      <CreateEditNoteForm title={title} body={note} isDraft />
    </StoreGate>
  );
};

export default CreateCmd;
