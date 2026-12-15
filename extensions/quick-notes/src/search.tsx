import { LaunchProps } from "@raycast/api";
import NotesList from "./components/notesList";
import StoreGate from "./components/storeGate";

export default function SearchCmd(props: LaunchProps<{ arguments: Arguments.Search }>) {
  const { text, tag } = props.arguments;
  return (
    <StoreGate>
      <NotesList sText={text} sTag={tag} />
    </StoreGate>
  );
}
