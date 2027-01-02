import { List, showHUD, getPreferenceValues } from "@raycast/api";
import { useEffect, useState } from "react";
import { lock } from "./deadbolt";
import { toastError } from "./fields";

interface Preferences {
  deadboltPath?: string;
}

/** Lock the Deadbolt store and confirm with a HUD. */
export default function LockDeadbolt() {
  const [done, setDone] = useState(false);
  const [error, setError] = useState<unknown>();

  useEffect(() => {
    if (done) return;
    const preferences = getPreferenceValues<Preferences>();
    const bin = preferences.deadboltPath?.trim() || "deadbolt";
    lock(bin)
      .then(() => showHUD("Deadbolt locked"))
      .then(() => setDone(true))
      .catch((err) => {
        setError(err);
        void toastError(err);
        setDone(true);
      });
  }, [done]);

  if (error) return null;
  return <List isLoading={!done} />;
}
