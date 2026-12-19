import { useRef, useState } from "react";
import type { Alarm } from "../core/types";
import { initialize, loadAlarms, report } from "./preferences";

export function useAlarms() {
  const failure = useRef<string | undefined>(undefined);
  const initialized = useRef(false);
  function read() {
    try {
      const rows = initialized.current ? loadAlarms() : initialize();
      initialized.current = true;
      failure.current = undefined;
      return rows;
    } catch (error) {
      if (failure.current !== String(error)) void report(error);
      failure.current = String(error);
      return undefined;
    }
  }
  const [rows, setRows] = useState<Alarm[]>(() => read() ?? []);
  const refresh = () => {
    const result = read();
    if (result) setRows(result);
  };
  return { rows, refresh };
}
