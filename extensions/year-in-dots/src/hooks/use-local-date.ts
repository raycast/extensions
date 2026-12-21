import { useEffect, useState } from "react";
import { watchLocalDate } from "../lib/date-progress";

export function useLocalDate() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => watchLocalDate(setNow), []);
  return { now, refresh: () => setNow(new Date()) };
}
