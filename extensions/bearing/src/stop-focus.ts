import { call, run } from "./bearing";

export default () => run("Couldn't stop focus", () => call("stop_focus"), true);
