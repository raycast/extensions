import { useEffect } from "react";
import { settleOnStart } from "./lib/jobs/env.js";
import { Doctor } from "./views/doctor.js";

export default function Command() {
  // Downloads that finished while no command was open: recorded and counted now, without holding up the view.
  useEffect(() => {
    void settleOnStart();
  }, []);
  return <Doctor />;
}
