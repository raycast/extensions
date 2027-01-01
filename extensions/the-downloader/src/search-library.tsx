import { useEffect } from "react";
import { settleOnStart } from "./lib/jobs/env.js";
import { SearchLibrary } from "./views/library-view.js";

export default function Command() {
  // Downloads that finished while no command was open: recorded and counted now, without holding up the view.
  useEffect(() => {
    void settleOnStart();
  }, []);
  return <SearchLibrary />;
}
