import { useEffect } from "react";

export default function useRefresh(refresh: () => void) {
  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 1000);
    return () => clearInterval(interval);
  }, [refresh]);
}
