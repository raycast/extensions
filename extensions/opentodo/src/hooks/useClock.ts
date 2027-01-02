import { useEffect, useState } from "react";

// Keep local times and day-based reminders current while a brief is open.
export function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(tick);
  }, []);
  return now;
}
