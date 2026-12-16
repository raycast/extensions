import { TimeoutForm } from "./components/TimeoutForm";
import { refreshInBackground } from "./lib/refresh";

export default function CreateTimeout() {
  return <TimeoutForm isRoot onSaved={refreshInBackground} />;
}
