import { LaunchProps } from "@raycast/api";
import { BookSearch } from "./views/BookSearch";

export default function SearchGoogleBooks(props: LaunchProps<{ arguments: Arguments.Index }>) {
  return <BookSearch initialQuery={props.arguments.query} />;
}
