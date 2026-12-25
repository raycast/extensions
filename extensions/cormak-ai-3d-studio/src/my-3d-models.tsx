import { ModelList } from "./models";
import { Session } from "./session";
export default function Command() {
  return <Session>{(account) => <ModelList key={account.user_id} />}</Session>;
}
