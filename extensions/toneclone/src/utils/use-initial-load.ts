import { useEffect, useRef } from "react";

// Raycast can replay mount effects. Start each stable loader once per form
// instance so an older response can't overwrite a selection or edited preview.
export function useInitialLoad(load: () => Promise<void>) {
  const started = useRef<typeof load | undefined>(undefined);
  useEffect(() => {
    if (started.current === load) return;
    started.current = load;
    void load();
  }, [load]);
}
